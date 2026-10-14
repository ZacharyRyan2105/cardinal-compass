import "server-only";
import { FunctionCallingConfigMode, type Content, type FunctionCall, type FunctionDeclaration, type Part } from "@google/genai";
import { CAREERS, COURSES, getCourse, normalizeCode, searchCourses } from "./catalog";
import { majorCareerFit } from "./careerFit";
import { AiLimitError, startAiAction } from "./aiBudget";
import { geminiEnabled } from "./gemini";
import { cleanReply } from "./replyClean";
import { addCourse, clearCourses, describeDiff, lightenQuarter, lockedReason, moveCourse, removeCourse, setTargetHours, similarCourses, swapCourse, type OpResult, type PlanState } from "./planTools";
import type { PlanSnapshot } from "./db";
import { currentQuarter, gradYear, slotLoad } from "./planner";
import { courseStates, degreeProgress } from "./progress";
import { CHAT_SYSTEM, courseLine, profileBlock } from "./prompts";
import { checkRequirements } from "./requirements";
import { QUARTER_NAMES, YEAR_NAMES, type ChatMessage, type PlanItem, type Quarter } from "./types";

/** Gemini function-calling tools that let the chat edit the student's plan. */
const slotProps = {
  year: { type: "integer", description: "1 = frosh, 2 = sophomore, 3 = junior, 4 = senior, 5 = 5th year" },
  quarter: { type: "string", enum: ["Aut", "Win", "Spr", "Sum"] },
};
export const TOOLS: FunctionDeclaration[] = [
  {
    name: "move_course",
    description: "Move a planned course to a different quarter.",
    parametersJsonSchema: { type: "object", properties: { code: { type: "string" }, ...slotProps }, required: ["code", "year", "quarter"] },
  },
  {
    name: "add_course",
    description: "Add a course to the plan. Omit year/quarter to auto-place it in the earliest quarter that fits.",
    parametersJsonSchema: {
      type: "object",
      properties: { code: { type: "string" }, ...slotProps, rationale: { type: "string", description: "1 sentence: why this course, why this quarter" } },
      required: ["code"],
    },
  },
  {
    name: "remove_course",
    description: "Remove a planned (not taken) course from the plan.",
    parametersJsonSchema: { type: "object", properties: { code: { type: "string" } }, required: ["code"] },
  },
  {
    name: "swap_course",
    description: "Replace one planned course with another, keeping the same quarter when possible.",
    parametersJsonSchema: {
      type: "object",
      properties: { old_code: { type: "string" }, new_code: { type: "string" }, rationale: { type: "string" } },
      required: ["old_code", "new_code"],
    },
  },
  {
    name: "clear_courses",
    description: "Remove all planned (not completed) courses in a year, or in one quarter of it, except the codes listed in keep. Use for requests like 'clear out my 5th year except MS&E 338'.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        year: slotProps.year,
        quarter: { ...slotProps.quarter, description: "omit to clear the whole year" },
        keep: { type: "array", items: { type: "string" } },
        only_suggested: { type: "boolean", description: "true = remove only [suggested] courses, keeping the student's [fixed] ones (use for 'remove the suggested courses')" },
      },
      required: ["year"],
    },
  },
  {
    name: "undo_last_change",
    description: "Restore the plan to how it was before the most recent change made in this chat (use for 'undo', 'put it back', 'add those back').",
    parametersJsonSchema: { type: "object", properties: {} },
  },
  {
    name: "lighten_quarter",
    description:
      "Lighten a quarter: moves the best [suggested] course out of it to another quarter up to graduation (checks offerings, prerequisites, units and hours; never drops a course). Use this for 'make X lighter' requests.",
    parametersJsonSchema: { type: "object", properties: slotProps, required: ["year", "quarter"] },
  },
  {
    name: "set_target_hours",
    description: "Change the student's max workload target (total hrs/week per quarter).",
    parametersJsonSchema: { type: "object", properties: { hours: { type: "integer" } }, required: ["hours"] },
  },
  {
    name: "search_courses",
    description: "Search the Stanford catalog by code, title keyword, skill, or professor name.",
    parametersJsonSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
  {
    name: "find_courses",
    description:
      "Search the catalog with filters, e.g. lighter WAYS courses offered in a given quarter. Returns courses sorted by weekly hours (lightest first). Use this before saying no course exists.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        ways: { type: "string", enum: ["AII", "SI", "SMA", "CE", "AQR", "FR", "ER", "EDP"] },
        quarter: { type: "string", enum: ["Aut", "Win", "Spr", "Sum"] },
        max_hours: { type: "integer", description: "max hrs/week" },
        subject: { type: "string", description: "department code, e.g. ECON" },
        query: { type: "string", description: "keyword in title/skills" },
      },
    },
  },
  {
    name: "find_similar_courses",
    description: "Find alternatives to a course that fill the same requirement / WAYS / skills.",
    parametersJsonSchema: { type: "object", properties: { code: { type: "string" } }, required: ["code"] },
  },
  {
    name: "get_course_details",
    description: "Get full details (description, hours, prereqs, professors) for a course.",
    parametersJsonSchema: { type: "object", properties: { code: { type: "string" } }, required: ["code"] },
  },
];

const EDIT_TOOLS = new Set(["lighten_quarter", "move_course", "add_course", "remove_course", "swap_course", "set_target_hours", "clear_courses", "undo_last_change"]);

export interface ChatAction {
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  message: string;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
interface ToolCtx {
  userText: string;
  undo: () => Promise<OpResult>;
}

/** Courses the student placed themselves (e.g. from their uploaded sheet) are only changed when the student names them. */
function guardPinned(state: PlanState, code: string, ctx: ToolCtx, verb: string): OpResult | null {
  const c = normalizeCode(code);
  const item = state.items.find((i) => i.courseCode === c);
  if (!item || item.status !== "pinned") return null;
  const said = ctx.userText.toUpperCase().replace(/\s+/g, "");
  if (said.includes(c.replace(/\s+/g, ""))) return null;
  return { ok: false, message: `Kept ${c}: it's from your own plan, so it's only ${verb} if you name it. (Use a [suggested] course instead, or ask the student.)` };
}

/** The assistant may not remove a course the student didn't name if that would leave a requirement unmet
 *  (e.g. dropping ENGLISH 90 to "lighten" a quarter breaks Creative Expression). Named removals still go through,
 *  with the usual warning. */
function guardRequirements(state: PlanState, code: string, ctx: ToolCtx): OpResult | null {
  const c = normalizeCode(code);
  if (!state.items.some((i) => i.courseCode === c)) return null;
  if (ctx.userText.toUpperCase().replace(/\s+/g, "").includes(c.replace(/\s+/g, ""))) return null;
  const req = (items: PlanItem[]) => checkRequirements(state.profile.major, items, state.profile.assignments).missing.map((m) => m.requirement.label);
  const now = new Set(req(state.items));
  const broken = req(state.items.filter((i) => i.courseCode !== c)).filter((l) => !now.has(l));
  if (!broken.length) return null;
  return { ok: false, message: `Kept ${c}: removing it would leave ${broken.join(", ")} unmet, and the student didn't ask to remove it. Move it to another quarter or swap it for a course that covers the same requirement instead.` };
}

/** The assistant asked for a COLLEGE/PWR course after sophomore year when that requirement is already met: answer
 *  with the rule (and what to do instead) before any other check, so it doesn't keep trying other COLLEGE courses. */
function guardEarlyOnly(state: PlanState, code: string, year: number | undefined): OpResult | null {
  const c = normalizeCode(code);
  const req = c.startsWith("COLLEGE ") ? "college" : /^PWR 1/.test(c) ? "pwr1" : /^PWR 2/.test(c) ? "pwr2" : null;
  if (!req || (year ?? 0) <= 2) return null;
  const met = checkRequirements(state.profile.major, state.items, state.profile.assignments).general.find((s) => s.requirement.id === req)?.satisfied;
  if (!met) return null;
  const name = req === "college" ? "COLLEGE" : req === "pwr1" ? "PWR 1" : "PWR 2";
  return { ok: false, message: `Not added: ${name} courses are for frosh and sophomore year, and this student's ${name} requirement is already met. Don't try another ${name} course; explain this and offer a non-${name} course that covers the same WAYS (use find_courses).` };
}

/** The assistant may not change a course in a completed or in-progress quarter: say so on the first request. */
function guardLocked(state: PlanState, code: string): OpResult | null {
  const c = normalizeCode(code);
  const items = state.items.filter((i) => i.courseCode === c);
  if (!items.length) return null;
  const reasons = items.map((i) => lockedReason(state, i));
  if (reasons.some((r) => !r)) return null; // a planned copy (repeatable course) can still change
  return { ok: false, message: `${c} can't be changed: ${reasons[0]}. Don't offer replacements for it; offer to adjust an upcoming quarter instead.` };
}

/** New units and hours of every quarter whose courses changed, so replies never reuse stale numbers. */
function loadsNote(before: PlanItem[], after: PlanItem[]): string {
  const where = (i: PlanItem) => `${i.year}-${i.quarter}`;
  const b = new Map(before.map((i) => [i.id, where(i)]));
  const a = new Map(after.map((i) => [i.id, where(i)]));
  const touched = new Set<string>();
  for (const [c, w] of b) if (a.get(c) !== w) touched.add(w);
  for (const [c, w] of a) if (b.get(c) !== w) touched.add(w);
  const loads = [...touched].sort().map((w) => {
    const [y, q] = w.split("-");
    const l = slotLoad(after, { year: Number(y), quarter: q as Quarter });
    return `${YEAR_NAMES[Number(y) - 1]} ${QUARTER_NAMES[q as Quarter]} is now ${l.units} units, ${l.hours} hrs/week`;
  });
  return loads.length ? ` ${loads.join("; ")}.` : "";
}

async function runTool(state: PlanState, name: string, args: any, ctx: ToolCtx): Promise<{ output: Record<string, unknown>; op?: OpResult }> {
  const slot = args.year && args.quarter ? { year: Number(args.year), quarter: args.quarter as Quarter } : undefined;
  let op: OpResult | undefined;
  const before = state.items.map((i) => ({ ...i }));
  switch (name) {
    case "move_course":
      op = guardLocked(state, args.code) ?? guardPinned(state, args.code, ctx, "moved") ?? (slot ? moveCourse(state, args.code, slot) : { ok: false, message: "move_course needs year and quarter" });
      break;
    case "lighten_quarter":
      op = slot ? lightenQuarter(state, slot) : { ok: false, message: "lighten_quarter needs year and quarter" };
      break;
    case "add_course":
      op = guardEarlyOnly(state, args.code, slot?.year) ?? addCourse(state, args.code, slot, args.rationale);
      break;
    case "remove_course":
      op = guardLocked(state, args.code) ?? guardPinned(state, args.code, ctx, "removed") ?? guardRequirements(state, args.code, ctx) ?? removeCourse(state, args.code);
      break;
    case "swap_course":
      op =
        guardLocked(state, args.old_code) ??
        guardPinned(state, args.old_code, ctx, "swapped") ??
        guardEarlyOnly(state, args.new_code, state.items.find((i) => i.courseCode === normalizeCode(String(args.old_code)))?.year) ??
        swapCourse(state, args.old_code, args.new_code, args.rationale);
      break;
    case "clear_courses":
      op = clearCourses(state, Number(args.year), args.quarter as Quarter | undefined, Array.isArray(args.keep) ? args.keep : [], Boolean(args.only_suggested));
      break;
    case "find_courses": {
      const tag: Record<string, string> = { AII: "WAY-A-II", SI: "WAY-SI", SMA: "WAY-SMA", CE: "WAY-CE", AQR: "WAY-AQR", FR: "WAY-FR", ER: "WAY-ER", EDP: "WAY-EDP" };
      const inPlan = new Set(state.items.map((i) => i.courseCode));
      const q = String(args.query ?? "").toLowerCase();
      const found = COURSES.filter(
        (c) =>
          !inPlan.has(c.code) &&
          c.terms.length > 0 &&
          !c.offeredNote &&
          (parseInt(c.number) || 0) < 300 &&
          (!args.ways || c.ways.includes(tag[args.ways])) &&
          (!args.quarter || c.terms.includes(args.quarter)) &&
          (!args.max_hours || c.hrsWeek <= Number(args.max_hours)) &&
          (!args.subject || c.subject === String(args.subject).toUpperCase()) &&
          (!q || c.title.toLowerCase().includes(q) || c.skills.some((k) => k.toLowerCase().includes(q))),
      )
        // undergraduate-level (< 200) courses first, then lightest
        .sort((a, b) => Number((parseInt(a.number) || 0) >= 200) - Number((parseInt(b.number) || 0) >= 200) || a.hrsWeek - b.hrsWeek)
        .slice(0, 12);
      return { output: { count: found.length, results: found.map((c) => courseLine(c, prereqStatusFor(state))) } };
    }
    case "undo_last_change":
      op = await ctx.undo();
      break;
    case "set_target_hours":
      op = setTargetHours(state, Number(args.hours));
      break;
    case "search_courses":
      return { output: { results: searchCourses(String(args.query ?? ""), 10).map((c) => courseLine(c, prereqStatusFor(state))) } };
    case "find_similar_courses": {
      const exclude = new Set(state.items.map((i) => i.courseCode));
      const at = state.items.find((i) => i.courseCode === normalizeCode(String(args.code)));
      return { output: { results: similarCourses(normalizeCode(String(args.code)), state.profile, exclude, 8, at?.quarter).map((c) => `${courseLine(c)} | why: ${c.why}`) } };
    }
    case "get_course_details": {
      const c = getCourse(String(args.code));
      return { output: c ? { course: courseLine(c, prereqStatusFor(state)), description: c.description, prereqText: c.prereqText } : { error: "Course not found" } };
    }
    default:
      return { output: { error: `Unknown tool ${name}` } };
  }
  // after an edit, give the model fresh context on the affected quarters + requirements
  const report = checkRequirements(state.profile.major, state.items, state.profile.assignments);
  if (op.ok && EDIT_TOOLS.has(name)) op.message += loadsNote(before, state.items);
  return {
    op,
    output: {
      ok: op.ok,
      message: op.message,
      warning: op.warning,
      hoursTarget: `${state.profile.targetHours} hrs/week per quarter`,
      unmetRequirements: report.missing.map((m) => m.requirement.label),
    },
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

const CLAIMS_EDIT = /\b(i('ve| have)?|i just)\s+(moved|added|removed|swapped|scheduled|placed|put|replaced)\b|\bhas been (moved|added|removed|swapped|scheduled)\b|\byou're all set\b/i;
// The student gave a goal-style command ("make my winter lighter") but the model only offered a change ("I can move...").
// (Specific requests like "add X" already reach a tool; nudging those made the model second-guess a correct refusal.)
const COMMAND = /^\s*(please\s+)?(make|lighten|balance|rebalance|fix|free up|reduce)\b/i;
const ONLY_OFFERS = /\b(i can|i could|would you like me to|want me to|shall i|should i)\b/i;

/** Reply text when the model returns no text: describe what actually happened instead of a bare "Done!". */
function summarize(actions: ChatAction[]): string {
  if (!actions.length) return "The assistant didn't respond to that one. Please try again, or rephrase with the course codes, e.g. \"swap COLLEGE 103 for SOC 108\". You can also swap or remove a course from its details panel on the plan.";
  return actions.map((a) => (a.ok ? a.message : `Could not complete: ${a.message}`)).join("\n");
}

/**
 * Everything the assistant sees about the student. Each course is tagged with its state so the model can
 * tell completed from planned, and every course carries its real title (so it never has to guess one).
 */
/** Where a prerequisite stands for this student: completed / in progress / planned <quarter> / not in your plan. */
function prereqStatusFor(state: PlanState): (code: string) => string {
  const states = courseStates(state.profile, state.items);
  return (code) => {
    const i = state.items.find((x) => x.courseCode === code);
    if (!i) return "not in your plan";
    const st = states[code];
    return st === "completed" ? "completed" : st === "inProgress" ? "in progress" : `planned ${YEAR_NAMES[i.year - 1]} ${i.quarter}`;
  };
}

/** Careers that fit the student's major (best first), each with its signature courses and their real titles. */
function careersBlock(profile: PlanState["profile"]): string {
  const list = CAREERS.filter((c) => c.majors.includes(profile.major))
    .sort((a, b) => majorCareerFit(b.id, profile.major) - majorCareerFit(a.id, profile.major))
    .slice(0, 8);
  if (!list.length) return "";
  return [
    "CAREERS FOR THIS MAJOR (best fit first; when asked about career options, name several of these, and only recommend the courses listed, with these exact titles):",
    ...list.map((c) => `  ${c.title} [${c.industry}]: ${c.courses.map((code) => `${code} (${getCourse(code)?.title ?? "?"})`).join("; ")}`),
  ].join("\n");
}

export function chatContext(state: PlanState): string {
  const { profile, items } = state;
  const states = courseStates(profile, items);
  const prog = degreeProgress(profile, items, states);
  const report = checkRequirements(profile.major, items, profile.assignments);
  // graduation is at the end of the last plan year: Senior Spring, or 5th Year Spring in a 5-year plan
  const grad = gradYear(profile);
  const byGrad = items.filter((i) => i.year <= grad);
  const gradReport = checkRequirements(profile.major, byGrad, profile.assignments);
  const tag = (code: string) => {
    const i = items.find((x) => x.courseCode === code)!;
    const st = states[code];
    return st === "completed" ? "completed" : st === "inProgress" ? "in progress" : i.status === "pinned" ? "fixed" : "suggested";
  };
  const quarters: string[] = [];
  for (let y = 1; y <= 5; y++)
    for (const q of ["Aut", "Win", "Spr", "Sum"] as Quarter[]) {
      const here = items.filter((i) => i.year === y && i.quarter === q);
      if (!here.length) continue;
      const load = slotLoad(items, { year: y, quarter: q });
      const lock = lockedReason(state, { year: y, quarter: q });
      const phase = !lock ? "upcoming" : lock.includes("in progress") ? "IN PROGRESS, can't change" : "COMPLETED, can't change";
      quarters.push(`  Y${y} ${q} (${YEAR_NAMES[y - 1]} ${q}, ${phase}) [${load.units}u, ${load.hours}h/wk]: ${here.map((i) => `${i.courseCode} [${tag(i.courseCode)}]`).join(", ")}`);
    }
  const reqLine = (s: (typeof report.major)[number]) => {
    const done = prog.doneReqIds.includes(s.requirement.id);
    const used = s.matched.slice(0, s.requirement.count ?? 1);
    const status = done ? "DONE" : !s.satisfied ? "MISSING" : used.every((c) => states[c] !== "planned") ? "IN PROGRESS" : "PLANNED";
    return `  ${status}: ${s.requirement.label} [${s.detail}]${s.matched.length ? ` via ${s.matched.map((c) => `${c} (${tag(c)})`).join(", ")}` : ""}${!s.satisfied && s.requirement.options ? ` options: ${s.requirement.options.map((o) => (getCourse(o)?.offeredNote ? `${o} (${getCourse(o)!.offeredNote!.toLowerCase()})` : o)).join(", ")}` : ""}`;
  };
  const prereqOf = prereqStatusFor(state);
  const titles = items.map((i) => {
    const c = getCourse(i.courseCode);
    const where = `in your plan: ${YEAR_NAMES[i.year - 1]} ${i.quarter} (${tag(i.courseCode)})`;
    return c ? `${courseLine(c, prereqOf)} | ${where}` : `${i.courseCode} | custom course (not in the catalog) | ${i.units ?? "?"}u | ${where}`;
  });
  return [
    "STUDENT PROFILE:",
    profileBlock(profile),
    `Current quarter: ${YEAR_NAMES[profile.classYear - 1]} ${currentQuarter()} (in progress). Earlier quarters are completed.`,
    "",
    `DEGREE PROGRESS: ${prog.completedUnits}/${prog.requiredUnits} units completed (${prog.completedPct}%), ${prog.inProgressUnits} in progress, ${prog.plannedUnits} planned in total (${prog.plannedPct}%). Requirements: ${prog.completedReqs} done, ${prog.plannedReqs} of ${prog.totalReqs} covered by the plan.`,
    (() => {
      const ok = gradReport.satisfiedCount === gradReport.totalCount && gradReport.units.planned >= gradReport.units.required;
      // earliest quarter by which every requirement and the unit total are met (e.g. a 5-year plan that could finish early)
      let doneBy = "";
      for (let y = 1; y <= grad && !doneBy; y++)
        for (const q of ["Aut", "Win", "Spr", "Sum"] as Quarter[]) {
          const upTo = items.filter((i) => i.year < y || (i.year === y && ["Aut", "Win", "Spr", "Sum"].indexOf(i.quarter) <= ["Aut", "Win", "Spr", "Sum"].indexOf(q)));
          const r = checkRequirements(profile.major, upTo, profile.assignments);
          if (r.satisfiedCount === r.totalCount && r.units.planned >= r.units.required) {
            doneBy = `${YEAR_NAMES[y - 1]} ${q}`;
            break;
          }
        }
      return `GRADUATION: ${grad}-year plan, graduates ${YEAR_NAMES[grad - 1]} Spring. ${ok ? "ON TRACK" : "NOT ON TRACK"}: ${gradReport.satisfiedCount}/${gradReport.totalCount} requirements, ${gradReport.units.planned}/${gradReport.units.required} units by then.${doneBy ? ` All requirements and units are met by ${doneBy}.` : ""}`;
    })(),
    "",
    "CURRENT PLAN (tags: completed | in progress | fixed = placed by the student | suggested = added by the planner):",
    ...quarters,
    "",
    "REQUIREMENTS (DONE = met by completed courses; IN PROGRESS = met once this quarter ends; PLANNED = met by future courses; MISSING = not covered):",
    ...[...report.major, ...report.general].map(reqLine),
    (() => {
      const left = [...report.major, ...report.general].filter((s) => !prog.doneReqIds.includes(s.requirement.id));
      return `NOT YET DONE (${left.length}; this is the full list when asked what's left): ${left.map((s) => s.requirement.label).join("; ") || "none"}`;
    })(),
    "",
    careersBlock(profile),
    "",
    "COURSES IN THE PLAN (use these exact titles and facts; don't describe a course beyond this data):",
    ...titles,
  ].join("\n");
}

const noAI = (reply: string) => ({ reply, actions: [] as ChatAction[], changed: false, profileChanged: false });

/**
 * Some models (notably small ones behind OpenAI-compatible gateways) occasionally write tool calls as
 * text, e.g. `print(default_api.add_course(code='STATS 60', year=4, quarter='Win'))`, instead of making
 * real function calls. Recover those so the edit actually happens.
 */
export function parseTextCalls(text: string): FunctionCall[] {
  const names = TOOLS.map((t) => t.name).join("|");
  const re = new RegExp(`(?:default_api\\.)?\\b(${names})\\s*\\(([^()]*)\\)`, "g");
  const calls: FunctionCall[] = [];
  for (const m of text.matchAll(re)) {
    const args: Record<string, unknown> = {};
    for (const part of m[2].match(/\w+\s*=\s*(\[[^\]]*\]|'[^']*'|"[^"]*"|[^,]+)/g) ?? []) {
      const [, k, raw] = part.match(/(\w+)\s*=\s*([\s\S]+)/)!;
      const v = raw.trim();
      args[k] = v.startsWith("[")
        ? (v.slice(1, -1).match(/'[^']*'|"[^"]*"/g) ?? []).map((x) => x.slice(1, -1))
        : /^['"]/.test(v)
          ? v.slice(1, -1)
          : /^-?\d+(\.\d+)?$/.test(v)
            ? Number(v)
            : v === "True" || v === "true"
              ? true
              : v === "False" || v === "false"
                ? false
                : v;
    }
    calls.push({ name: m[1], args });
  }
  return calls;
}

export async function runChat(
  state: PlanState,
  history: ChatMessage[],
  userText: string,
  opts: { popSnapshot: () => Promise<PlanSnapshot | null> } = { popSnapshot: async () => null },
) {
  if (!geminiEnabled) {
    return noAI(
      "The assistant is not configured. Add `STANFORD_AI_API_KEY` (or `GEMINI_API_KEY`) to `.env.local` (see the README). Until then you can still drag courses between quarters, use **Find similar** on any course, and click **Rebuild plan**.",
    );
  }
  let meter: Awaited<ReturnType<typeof startAiAction>>;
  try {
    meter = await startAiAction(state.profile.userId, "chat");
  } catch (e) {
    if (e instanceof AiLimitError) return noAI(`${e.message} You can still drag courses, use **Find similar**, and the requirement tracker.`);
    throw e;
  }

  // catalog courses the student names that aren't in the plan, so questions like "when is ECON 160 offered?"
  // are answered from data even if the model skips get_course_details
  const inPlan = new Set(state.items.map((i) => i.courseCode));
  const named = [...new Set([...userText.toUpperCase().replace(/MS\s*&\s*E/g, "MS&E").matchAll(/\b([A-Z][A-Z&]{1,9})\s?(\d{1,3}[A-Z]{0,4})\b/g)].map((m) => `${m[1]} ${m[2]}`))]
    .filter((c) => !inPlan.has(c))
    .map((c) => getCourse(c))
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
    .slice(0, 5);
  const context =
    chatContext(state) +
    (named.length ? `\n\nCOURSES THE STUDENT MENTIONED (not in the plan; catalog data):\n${named.map((c) => courseLine(c, prereqStatusFor(state))).join("\n")}` : "");

  // cost: only the last 8 messages of history, at most 4 tool rounds, short replies
  const contents: Content[] = [
    ...history.slice(-8).map((m) => ({ role: m.role, parts: [{ text: m.content }] })),
    { role: "user", parts: [{ text: userText }] },
  ];
  const actions: ChatAction[] = [];
  let changed = false;
  let profileChanged = false;
  let nudged = false;
  let nudgedEmpty = false;
  let forceTool = false;
  const ctx: ToolCtx = {
    userText,
    undo: async () => {
      const snap = await opts.popSnapshot();
      if (!snap) return { ok: false, message: "There's no earlier change to undo." };
      const restored = snap.items.map((i) => ({ ...i, userId: state.profile.userId }));
      const changes = describeDiff(state.items, restored);
      state.items = restored;
      if (snap.assignments !== undefined) state.profile.assignments = snap.assignments;
      profileChanged = true;
      return { ok: true, message: `Undid ${snap.label}${changes.length ? `: ${changes.join(", ")}` : ""}.` };
    },
  };

  try {
    for (let turn = 0; turn < 4; turn++) {
      const res = await meter.generate(
        {
          model: process.env.STANFORD_AI_CHAT_MODEL || undefined,
          contents,
          config: {
            systemInstruction: `${CHAT_SYSTEM}\n\n${context}`,
            tools: [{ functionDeclarations: TOOLS }],
            temperature: 0.2, // low: the same request should get the same handling every time
            // after an empty reply, require a tool call (models sometimes go silent when a call fails to form)
            ...(forceTool ? { toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.ANY } } } : {}),
          },
        },
        600,
      );
      forceTool = false;
      let calls = res.functionCalls ?? [];
      const textCalls = calls.length ? [] : parseTextCalls(res.text ?? "");
      if (textCalls.length) calls = textCalls; // model wrote the calls as text: run them for real
      if (!calls.length) {
        const reply = cleanReply(res.text ?? "");
        // Empty reply: ask once more instead of showing a generic error.
        if (!reply && !actions.length && !nudgedEmpty && turn < 3) {
          nudgedEmpty = true;
          forceTool = true;
          contents.push({ role: "user", parts: [{ text: "SYSTEM CHECK (not from the student): your last reply was empty. Use the tools to make the change the student asked for, or answer them directly." }] });
          continue;
        }
        // Small models sometimes claim an edit without calling a tool: send them back once to actually do it.
        if (!nudged && !actions.some((a) => a.ok) && CLAIMS_EDIT.test(reply) && turn < 3) {
          nudged = true;
          contents.push({ role: "model", parts: [{ text: reply }] });
          contents.push({ role: "user", parts: [{ text: "SYSTEM CHECK (not from the student): you described a plan change but did not call a tool, so nothing changed. Call the correct tool now, or tell the student plainly that you could not make the change and why." }] });
          continue;
        }
        if (!nudged && !actions.length && COMMAND.test(userText) && ONLY_OFFERS.test(reply) && turn < 3) {
          nudged = true;
          contents.push({ role: "model", parts: [{ text: reply }] });
          contents.push({ role: "user", parts: [{ text: "SYSTEM CHECK (not from the student): the student's message was an instruction, so they already gave permission. Make the change you offered now with a tool call, then report the result. Only ask if the request is genuinely ambiguous (e.g. which of several courses)." }] });
          continue;
        }
        return { reply: reply || summarize(actions), actions, changed, profileChanged };
      }

      contents.push(textCalls.length ? { role: "model", parts: calls.map((c) => ({ functionCall: c })) } : (res.candidates?.[0]?.content ?? { role: "model", parts: calls.map((c) => ({ functionCall: c })) }));
      const responses: Part[] = [];
      for (const call of calls) {
        const name = call.name ?? "";
        const { output, op } = await runTool(state, name, call.args ?? {}, ctx);
        if (op) {
          actions.push({ tool: name, args: call.args ?? {}, ok: op.ok, message: op.message + (op.warning ? ` Note: ${op.warning}` : "") });
          if (op.ok && EDIT_TOOLS.has(name)) changed = true;
          if (op.ok && name === "set_target_hours") profileChanged = true;
        }
        responses.push({ functionResponse: { id: call.id, name, response: output } });
      }
      contents.push({ role: "user", parts: responses });
    }
    return { reply: summarize(actions), actions, changed, profileChanged };
  } finally {
    await meter.commit();
  }
}

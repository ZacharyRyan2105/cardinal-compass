import "server-only";
import type { Content, FunctionDeclaration, Part } from "@google/genai";
import { getCourse, normalizeCode, searchCourses } from "./catalog";
import { AiLimitError, startAiAction } from "./aiBudget";
import { geminiEnabled } from "./gemini";
import { cleanReply } from "./replyClean";
import { addCourse, moveCourse, removeCourse, setTargetHours, similarCourses, swapCourse, type OpResult, type PlanState } from "./planTools";
import { slotLoad } from "./planner";
import { CHAT_SYSTEM, courseLine, planBlock, profileBlock } from "./prompts";
import { checkRequirements, requirementsSummary } from "./requirements";
import type { ChatMessage, Quarter } from "./types";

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

const EDIT_TOOLS = new Set(["move_course", "add_course", "remove_course", "swap_course", "set_target_hours"]);

export interface ChatAction {
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  message: string;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function runTool(state: PlanState, name: string, args: any): { output: Record<string, unknown>; op?: OpResult } {
  const slot = args.year && args.quarter ? { year: Number(args.year), quarter: args.quarter as Quarter } : undefined;
  let op: OpResult | undefined;
  switch (name) {
    case "move_course":
      op = slot ? moveCourse(state, args.code, slot) : { ok: false, message: "move_course needs year and quarter" };
      break;
    case "add_course":
      op = addCourse(state, args.code, slot, args.rationale);
      break;
    case "remove_course":
      op = removeCourse(state, args.code);
      break;
    case "swap_course":
      op = swapCourse(state, args.old_code, args.new_code, args.rationale);
      break;
    case "set_target_hours":
      op = setTargetHours(state, Number(args.hours));
      break;
    case "search_courses":
      return { output: { results: searchCourses(String(args.query ?? ""), 10).map(courseLine) } };
    case "find_similar_courses": {
      const exclude = new Set(state.items.map((i) => i.courseCode));
      return { output: { results: similarCourses(normalizeCode(String(args.code)), state.profile, exclude, 8).map((c) => `${courseLine(c)} | why: ${c.why}`) } };
    }
    case "get_course_details": {
      const c = getCourse(String(args.code));
      return { output: c ? { course: courseLine(c), description: c.description, prereqText: c.prereqText } : { error: "Course not found" } };
    }
    default:
      return { output: { error: `Unknown tool ${name}` } };
  }
  // after an edit, give the model fresh context on the affected quarters + requirements
  const report = checkRequirements(state.profile.major, state.items, state.profile.assignments);
  const touched = state.items.find((i) => i.courseCode === normalizeCode(String(args.code ?? args.new_code ?? "")));
  const load = touched ? slotLoad(state.items, touched) : undefined;
  return {
    op,
    output: {
      ok: op.ok,
      message: op.message,
      warning: op.warning,
      quarterLoad: load && touched ? `Y${touched.year} ${touched.quarter}: ${load.hours} hrs/wk, ${load.units} units (target ${state.profile.targetHours}h)` : undefined,
      unmetRequirements: report.missing.map((m) => m.requirement.label),
    },
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

const CLAIMS_EDIT = /\b(i('ve| have)?|i just)\s+(moved|added|removed|swapped|scheduled|placed|put|replaced)\b|\bhas been (moved|added|removed|swapped|scheduled)\b|\byou're all set\b/i;

/** Reply text when the model returns no text: describe what actually happened instead of a bare "Done!". */
function summarize(actions: ChatAction[]): string {
  if (!actions.length) return "Sorry, I didn't catch that. Could you rephrase? For example: \"move CS 106B to sophomore winter\".";
  return actions.map((a) => (a.ok ? a.message : `Could not complete: ${a.message}`)).join("\n");
}

const noAI = (reply: string) => ({ reply, actions: [] as ChatAction[], changed: false, profileChanged: false });

export async function runChat(state: PlanState, history: ChatMessage[], userText: string) {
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

  const context = [
    "STUDENT PROFILE:",
    profileBlock(state.profile),
    "",
    "CURRENT PLAN:",
    planBlock(state.items),
    "",
    "REQUIREMENT STATUS:",
    requirementsSummary(checkRequirements(state.profile.major, state.items, state.profile.assignments)),
    "",
    "Details for planned (not yet taken) courses:",
    ...state.items.filter((i) => i.status === "planned").map((i) => getCourse(i.courseCode)).filter(Boolean).map((c) => courseLine(c!)),
  ].join("\n");

  // cost: only the last 8 messages of history, at most 4 tool rounds, short replies
  const contents: Content[] = [
    ...history.slice(-8).map((m) => ({ role: m.role, parts: [{ text: m.content }] })),
    { role: "user", parts: [{ text: userText }] },
  ];
  const actions: ChatAction[] = [];
  let changed = false;
  let profileChanged = false;
  let nudged = false;

  try {
    for (let turn = 0; turn < 4; turn++) {
      const res = await meter.generate(
        { model: process.env.STANFORD_AI_CHAT_MODEL || undefined, contents, config: { systemInstruction: `${CHAT_SYSTEM}\n\n${context}`, tools: [{ functionDeclarations: TOOLS }], temperature: 0.4 } },
        600,
      );
      const calls = res.functionCalls ?? [];
      if (!calls.length) {
        const reply = cleanReply(res.text ?? "");
        // Small models sometimes claim an edit without calling a tool: send them back once to actually do it.
        if (!nudged && !actions.some((a) => a.ok) && CLAIMS_EDIT.test(reply) && turn < 3) {
          nudged = true;
          contents.push({ role: "model", parts: [{ text: reply }] });
          contents.push({ role: "user", parts: [{ text: "SYSTEM CHECK (not from the student): you described a plan change but did not call a tool, so nothing changed. Call the correct tool now, or tell the student plainly that you could not make the change and why." }] });
          continue;
        }
        return { reply: reply || summarize(actions), actions, changed, profileChanged };
      }

      contents.push(res.candidates?.[0]?.content ?? { role: "model", parts: calls.map((c) => ({ functionCall: c })) });
      const responses: Part[] = [];
      for (const call of calls) {
        const name = call.name ?? "";
        const { output, op } = runTool(state, name, call.args ?? {});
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

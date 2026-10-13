import "server-only";
import { courseUnits, customCourse, getCourse, normalizeCode, repeatable } from "./catalog";
import { getPlan, getProfile, replacePlan, saveProfile } from "./db";
import { autoSlots, canPlace, currentQuarter, earlyOnlyIssue, findSlot, slotLoad, missingPrereqs, newId, plannableSlots, sameSlot, slotIndex, type Slot } from "./planner";
import { checkRequirements, requirementsFor } from "./requirements";
import { courseStates, degreeProgress, itemStates } from "./progress";
import { ELECTIVE_BUCKET, UNAPPLIED_BUCKET, type Assignment, type Course, type PlanItem, type Profile, type Quarter } from "./types";
import { similarCourses } from "./similar";

/**
 * Plan edit operations shared by the dashboard (drag & drop, hover-card buttons) and the
 * Gemini chat tools. Each returns a human-readable message; hard violations block the edit,
 * soft ones (hours over target) are allowed but reported as warnings.
 */

export interface OpResult {
  ok: boolean;
  message: string;
  warning?: string;
}

export interface PlanState {
  profile: Profile;
  items: PlanItem[];
}

const QUARTERS: Quarter[] = ["Aut", "Win", "Spr", "Sum"];

function slotLabel(s: Slot) {
  return `${["Frosh", "Sophomore", "Junior", "Senior", "5th-year"][s.year - 1]} ${{ Aut: "Autumn", Win: "Winter", Spr: "Spring", Sum: "Summer" }[s.quarter]}`;
}

function validSlot(state: PlanState, slot: Slot): string | null {
  if (slot.year < 1 || slot.year > (state.profile.fiveYear ? 5 : 4)) return `year ${slot.year} isn't in your plan`;
  if (!QUARTERS.includes(slot.quarter)) return `unknown quarter ${slot.quarter}`;
  if (slot.quarter === "Sum" && !state.profile.includeSummer) return "summer quarters are turned off in your profile";
  const open = plannableSlots(state.profile, state.items);
  if (!open.some((s) => sameSlot(s, slot))) {
    const now = { year: state.profile.classYear, quarter: currentQuarter() };
    return sameSlot(slot, now) ? `${slotLabel(slot)} is the current quarter (already in progress), so courses can't be added to it` : `${slotLabel(slot)} is already completed`;
  }
  return null;
}

/**
 * Why courses in `slot` can't be changed, or null if they can: quarters before the current one are completed,
 * and the current quarter is in progress. Used so the assistant says so on the first request.
 */
export function lockedReason(state: PlanState, slot: Slot): string | null {
  const now = { year: state.profile.classYear, quarter: currentQuarter() };
  const label = slotLabel(slot);
  if (sameSlot(slot, now))
    return `${label} is the current quarter (already in progress), so its courses can't be changed here. Adding or dropping a class this quarter is done in Axess`;
  if (slotIndex(slot) < slotIndex(now))
    return `${label} is a completed quarter (the current quarter is ${slotLabel(now)}), so its courses can't be changed. Completed courses are only corrected on the Profile page`;
  return null;
}

/** Check a placement; split into hard errors vs. soft (hours) warnings. */
/** Who is making an edit: the student's own dashboard edits may override the COLLEGE/PWR timing rule (with a warning). */
export type EditBy = "student" | "assistant";

function judge(code: string, slot: Slot, items: PlanItem[], state: PlanState, by: EditBy = "assistant"): { error?: string; warning?: string } {
  const note = getCourse(code)?.offeredNote;
  const unavailable = note ? `${code}: ${note.toLowerCase()}` : null;
  if (unavailable && by === "assistant") return { error: `${unavailable}, so it can only be added by you` };
  const early = earlyOnlyIssue(code, slot, state.profile, items);
  if (early && by === "assistant") return { error: early };
  const opts = { targetHours: state.profile.targetHours, slots: [slot] };
  const strict = canPlace(code, slot, items, opts);
  const relaxed = strict ? canPlace(code, slot, items, opts, true) : null;
  if (relaxed) return { error: relaxed };
  const warning = [strict, early, unavailable].filter(Boolean).join("; ") || undefined;
  return warning ? { warning } : {};
}

/** The plan item to edit: a specific instance when `itemId` is given (repeated courses), else the first with that code. */
function findItem(state: PlanState, code: string, itemId?: string): PlanItem | undefined {
  return (itemId && state.items.find((i) => i.id === itemId && i.courseCode === code)) || state.items.find((i) => i.courseCode === code && i.status !== "taken") || state.items.find((i) => i.courseCode === code);
}

export function moveCourse(state: PlanState, codeIn: string, slot: Slot, by: EditBy = "assistant", itemId?: string): OpResult {
  const code = normalizeCode(codeIn);
  const item = findItem(state, code, itemId);
  if (!item) return { ok: false, message: `${code} isn't in your plan.` };
  if (item.status === "taken") return { ok: false, message: `${code} is already taken, so it can't move.` };
  const bad = validSlot(state, slot);
  if (bad) return { ok: false, message: `Can't move ${code}: ${bad}.` };
  const others = state.items.filter((i) => i.id !== item.id);
  const { error, warning } = judge(code, slot, others, state, by);
  if (error) return { ok: false, message: `Can't move ${code} to ${slotLabel(slot)}: ${error}.` };
  // moving a course earlier than a planned course that requires it is fine; later than a dependent is not
  const dependents = others.filter((i) => getCourse(i.courseCode)?.prereqs.includes(code) && slotIndex(i) <= slotIndex(slot));
  if (dependents.length)
    return { ok: false, message: `Can't move ${code} to ${slotLabel(slot)}: ${dependents.map((d) => d.courseCode).join(", ")} require it first.` };
  item.year = slot.year;
  item.quarter = slot.quarter;
  return { ok: true, message: `Moved ${code} to ${slotLabel(slot)}.`, warning };
}

/** Requirements this course is an option for that other courses already fill, e.g. "Game theory (ECON 160 or 180)
 *  is already covered by ECON 180", so the student isn't nudged into a course that adds no requirement credit. */
function alreadyCoveredNote(state: PlanState, code: string): string | undefined {
  const report = checkRequirements(state.profile.major, state.items, state.profile.assignments);
  const covered = report.major.filter((s) => s.requirement.options?.includes(code) && s.satisfied && !s.matched.includes(code));
  if (!covered.length) return undefined;
  return covered.map((s) => `${s.requirement.label} is already covered by ${s.matched.join(", ")}, so ${code} wouldn't add credit there`).join("; ");
}

/**
 * Lighten one quarter deterministically: try moving each [suggested] course there to every remaining quarter
 * before graduation (respecting offerings, prerequisites, 20 units, and the hours target) and make the move that
 * frees the most hours. Never drops a course, so requirements stay met. Student-placed and completed courses
 * aren't touched.
 */
export function lightenQuarter(state: PlanState, slot: Slot): OpResult {
  const locked = lockedReason(state, slot);
  if (locked) return { ok: false, message: `${locked}. Offer to lighten an upcoming quarter instead.` };
  const here = state.items.filter((i) => sameSlot(i, slot) && i.status === "planned");
  const before = slotLoad(state.items, slot).hours;
  let best: { code: string; id: string; to: Slot; freed: number } | null = null;
  for (const item of here) {
    for (const to of autoSlots(state.profile, state.items)) {
      if (sameSlot(to, slot)) continue;
      const trial: PlanState = { ...state, items: state.items.map((i) => ({ ...i })) };
      const r = moveCourse(trial, item.courseCode, to, "assistant", item.id);
      if (!r.ok || r.warning) continue; // skip moves that would push the other quarter over the hours target
      const freed = before - slotLoad(trial.items, slot).hours;
      if (!best || freed > best.freed || (freed === best.freed && slotIndex(to) < slotIndex(best.to))) best = { code: item.courseCode, id: item.id, to, freed };
    }
  }
  if (!best) {
    const names = here.map((i) => i.courseCode);
    return {
      ok: false,
      message: `No suggested course in ${slotLabel(slot)} can move to another quarter before graduation without breaking offerings, prerequisites, the 20-unit limit or the hours target${names.length ? ` (tried ${names.join(", ")})` : " (it has no suggested courses; the rest were placed by the student, so only change one they name)"}. Use find_courses to look for a lighter replacement to swap in.`,
    };
  }
  const r = moveCourse(state, best.code, best.to, "assistant", best.id);
  return { ...r, message: `${r.message} ${slotLabel(slot)} drops from ${before} to ${before - best.freed} hrs/week.` };
}

export function addCourse(state: PlanState, codeIn: string, slot?: Slot, rationale?: string, by: EditBy = "assistant"): OpResult {
  const code = normalizeCode(codeIn);
  const course = getCourse(code);
  if (!course) return { ok: false, message: `${codeIn} isn't in the current Stanford catalog.` };
  const rep = repeatable(code);
  const copies = state.items.filter((i) => i.courseCode === code);
  if (copies.length && !rep) return { ok: false, message: `${code} is already in your plan.` };
  if (rep) {
    const used = copies.reduce((a, i) => a + courseUnits(code, i.units), 0);
    if (used + courseUnits(code) > rep.maxUnits)
      return { ok: false, message: `${code} can be repeated for credit up to ${rep.maxUnits} units, and your plan already has ${used} units of it.` };
    if (slot && copies.some((i) => sameSlot(i, slot))) return { ok: false, message: `${code} is already in ${slotLabel(slot)}; it can be taken once per quarter.` };
  }
  let target = slot;
  let warning: string | undefined;
  const extra = () => {
    const names = { Aut: "Autumn", Win: "Winter", Spr: "Spring", Sum: "Summer" } as const;
    const notes: string[] = [];
    if (course.terms.length) notes.push(`${code} is offered in ${course.terms.map((t) => names[t]).join("/")}`);
    const missing = missingPrereqs(code, new Set(state.items.map((i) => i.courseCode)));
    if (missing.length) notes.push(`its prerequisite${missing.length > 1 ? "s" : ""} ${missing.join(", ")} ${missing.length > 1 ? "aren't" : "isn't"} in the plan`);
    const covered = alreadyCoveredNote(state, code);
    if (covered) notes.push(covered);
    return notes.length ? ` (${notes.join("; ")})` : "";
  };
  if (target) {
    const bad = validSlot(state, target);
    if (bad) return { ok: false, message: `Can't add ${code}: ${bad}${extra()}.` };
    const j = judge(code, target, state.items, state, by);
    if (j.error) return { ok: false, message: `Can't add ${code} to ${slotLabel(target)}: ${j.error}${extra()}.` };
    warning = j.warning;
  } else {
    // auto-placement uses every remaining quarter through graduation
    const found = findSlot(code, state.items, { targetHours: state.profile.targetHours, slots: autoSlots(state.profile, state.items), allowOverHours: true, profile: state.profile });
    if (!found) return { ok: false, message: noRoomReason(state, code, course) };
    target = found;
  }
  state.items.push({ id: newId(), userId: state.profile.userId, courseCode: code, year: target.year, quarter: target.quarter, status: "planned", rationale });
  const missing = missingPrereqs(code, new Set(state.items.map((i) => i.courseCode)));
  if (missing.length) warning = [warning, `prerequisite ${missing.join(", ")} isn't in the plan yet; add it to an earlier quarter`].filter(Boolean).join("; ");
  const covered = alreadyCoveredNote(state, code);
  if (covered) warning = [warning, covered].filter(Boolean).join("; ");
  return { ok: true, message: `Added ${code} (${course.title}) to ${slotLabel(target)}.`, warning };
}

/** Explain why a course couldn't be placed: not offered in any remaining quarter vs. all such quarters full. */
function noRoomReason(state: PlanState, code: string, course: Course): string {
  const names = { Aut: "Autumn", Win: "Winter", Spr: "Spring", Sum: "Summer" } as const;
  const terms = course.terms.map((t) => names[t]).join("/") || "irregularly";
  const remaining = autoSlots(state.profile, state.items);
  const offered = remaining.filter((s) => !course.terms.length || course.terms.includes(s.quarter));
  if (!offered.length) return `${code} is only offered in ${terms}, and none of your remaining quarters before graduation are ${terms} quarters.`;
  return `${code} is offered in ${terms}, but every remaining ${terms} quarter (${offered.map(slotLabel).join(", ")}) is at the 20-unit limit or over your hours target.`;
}

export function removeCourse(state: PlanState, codeIn: string, itemId?: string): OpResult {
  const code = normalizeCode(codeIn);
  const item = findItem(state, code, itemId);
  if (!item) return { ok: false, message: `${code} isn't in your plan.` };
  if (item.status === "taken") return { ok: false, message: `${code} is a taken course; edit taken courses in your profile.` };
  state.items = state.items.filter((i) => i.id !== item.id);
  const report = checkRequirements(state.profile.major, state.items, state.profile.assignments);
  const broke = report.missing.filter((m) => m.requirement.options?.includes(code) || m.requirement.subjects?.includes(code.split(" ")[0]));
  return {
    ok: true,
    message: `Removed ${code} from ${slotLabel(item)}.`,
    warning: broke.length
      ? `This leaves ${broke.map((b) => b.requirement.label).join(", ")} unmet.` +
        broke
          .map((b) => {
            const opts = (b.requirement.options ?? []).filter((o) => o !== code && !state.items.some((i) => i.courseCode === o));
            return opts.length ? ` Options for ${b.requirement.label}: ${opts.slice(0, 3).map((o) => `${o} (${getCourse(o)?.terms.join("/") || "?"})`).join(", ")}.` : "";
          })
          .join("")
      : undefined,
  };
}

/** Remove every planned course in a year (optionally one quarter), keeping completed courses and `except`. */
export function clearCourses(state: PlanState, year: number, quarter?: Quarter, except: string[] = [], onlySuggested = false): OpResult {
  const keep = new Set(except.map(normalizeCode));
  const gone = state.items.filter(
    (i) =>
      i.status !== "taken" &&
      !lockedReason(state, i) && // completed / in-progress quarters stay as they are
      (!onlySuggested || i.status === "planned") &&
      i.year === year &&
      (!quarter || i.quarter === quarter) &&
      !keep.has(i.courseCode),
  );
  if (!gone.length && quarter && lockedReason(state, { year, quarter })) return { ok: false, message: `${lockedReason(state, { year, quarter })}.` };
  if (!gone.length) return { ok: false, message: `Nothing to remove in ${quarter ? slotLabel({ year, quarter }) : `year ${year}`}${onlySuggested ? " (no suggested courses there)" : ""}.` };
  const ids = new Set(gone.map((i) => i.id));
  state.items = state.items.filter((i) => !ids.has(i.id));
  return { ok: true, message: `Removed ${gone.map((i) => `${i.courseCode} (${slotLabel(i)})`).join(", ")}.` };
}

export function swapCourse(state: PlanState, oldIn: string, newIn: string, rationale?: string, by: EditBy = "assistant", itemId?: string): OpResult {
  const oldCode = normalizeCode(oldIn);
  const item = findItem(state, oldCode, itemId);
  if (!item) return { ok: false, message: `${oldCode} isn't in your plan.` };
  if (item.status === "taken") return { ok: false, message: `${oldCode} is already taken.` };
  const slot = { year: item.year, quarter: item.quarter };
  const before = state.items;
  state.items = state.items.filter((i) => i.id !== item.id);
  let res = addCourse(state, newIn, slot, rationale ?? item.rationale, by);
  if (!res.ok) res = addCourse(state, newIn, undefined, rationale ?? item.rationale, by); // different quarter if needed
  if (!res.ok) {
    state.items = before;
    return { ok: false, message: `Couldn't swap: ${res.message}` };
  }
  return { ok: true, message: `Swapped ${oldCode} → ${res.message.replace(/^Added /, "")}`, warning: res.warning };
}

export function setTargetHours(state: PlanState, hours: number): OpResult {
  const h = Math.round(Math.min(70, Math.max(20, hours)));
  state.profile.targetHours = h;
  const now = slotIndex({ year: state.profile.classYear, quarter: currentQuarter() });
  const over: string[] = [];
  for (let y = 1; y <= 5; y++)
    for (const q of ["Aut", "Win", "Spr", "Sum"] as Quarter[]) {
      if (slotIndex({ year: y, quarter: q }) < now) continue;
      const l = slotLoad(state.items, { year: y, quarter: q });
      if (l.hours > h) over.push(`${slotLabel({ year: y, quarter: q })} (${l.hours}h)`);
    }
  return { ok: true, message: `Set your max workload to ${h} hrs/week per quarter.`, warning: over.length ? `Now over the new limit: ${over.join(", ")}.` : undefined };
}

/** Human-readable diff between two plan states, e.g. "ENGLISH 90 back to Senior Winter". */
export function describeDiff(before: PlanItem[], after: PlanItem[]): string[] {
  // keyed by item id, so a repeated course (e.g. ATHLETIC 10 in several quarters) is tracked per instance
  const b = new Map(before.map((i) => [i.id, i]));
  const a = new Map(after.map((i) => [i.id, i]));
  const out: string[] = [];
  for (const [id, i] of a) if (!b.has(id)) out.push(`${i.courseCode} restored to ${slotLabel(i)}`);
  for (const [id, i] of b) if (!a.has(id)) out.push(`${i.courseCode} removed`);
  for (const [id, i] of a) if (b.has(id) && !sameSlot(b.get(id)!, i)) out.push(`${i.courseCode} back to ${slotLabel(i)}`);
  return out;
}

// ---------- requirement assignments (Requirements page drag & drop) ----------

const bucketLabel = (majorId: string, id: string) =>
  id === ELECTIVE_BUCKET ? "General electives" : id === UNAPPLIED_BUCKET ? "Not yet applied" : requirementsFor(majorId).find((r) => r.id === id)?.label ?? id;

/** Move `code` from bucket `from` to bucket `to` (requirement id, "elective", or "none"). */
export function assignCourse(state: PlanState, codeIn: string, from: string, to: string): OpResult {
  const code = normalizeCode(codeIn);
  const { major } = state.profile;
  if (!state.items.some((i) => i.courseCode === code)) return { ok: false, message: `${code} isn't in your plan.` };
  if (from === to) return { ok: true, message: "No change." };
  const report = checkRequirements(major, state.items, state.profile.assignments);
  if (!report.eligible[code]?.includes(to)) return { ok: false, message: `${code} can't count toward ${bucketLabel(major, to)}.` };

  const reqs = new Map(requirementsFor(major).map((r) => [r.id, r]));
  const isWays = (id: string) => Boolean(reqs.get(id)?.ways);
  const a: Assignment = { ...(state.profile.assignments?.[code] ?? {}) };
  // the WAYS the course currently counts toward (explicit choice, or what auto-matching gave it)
  const currentWays = a.ways ?? report.general.filter((g) => g.requirement.ways && g.matched.includes(code)).map((g) => g.requirement.id);

  if (to === UNAPPLIED_BUCKET) {
    a.req = UNAPPLIED_BUCKET;
    a.ways = [];
  } else if (to === ELECTIVE_BUCKET) {
    if (isWays(from)) a.ways = currentWays.filter((w) => w !== from);
    else a.req = ELECTIVE_BUCKET;
  } else if (isWays(to)) {
    const next = currentWays.filter((w) => w !== from);
    if (!next.includes(to)) {
      if (next.length >= 2) return { ok: false, message: `${code} already counts toward 2 WAYS (the Stanford maximum). Move it out of one first.` };
      next.push(to);
    }
    a.ways = next;
    if (a.req === UNAPPLIED_BUCKET) delete a.req;
  } else {
    a.req = to;
    if (a.ways?.length === 0 && from === UNAPPLIED_BUCKET) delete a.ways;
  }
  state.profile.assignments = { ...(state.profile.assignments ?? {}), [code]: a };
  if (to === ELECTIVE_BUCKET && isWays(from)) return { ok: true, message: `${code} no longer counts toward ${bucketLabel(major, from)}.` };
  return { ok: true, message: `${code} now counts toward ${bucketLabel(major, to)}.` };
}

/** Return a course (or every course) to automatic matching. */
export function resetAssignment(state: PlanState, codeIn?: string): OpResult {
  if (!codeIn) {
    state.profile.assignments = {};
    return { ok: true, message: "All courses are back to automatic matching." };
  }
  const code = normalizeCode(codeIn);
  const next = { ...(state.profile.assignments ?? {}) };
  delete next[code];
  state.profile.assignments = next;
  return { ok: true, message: `${code} is back to automatic matching.` };
}

// ---------- persistence + view model ----------

export async function loadState(userId: string): Promise<PlanState | null> {
  const [profile, items] = await Promise.all([getProfile(userId), getPlan(userId)]);
  return profile ? { profile, items } : null;
}

export async function saveState(state: PlanState, profileChanged = false) {
  await replacePlan(state.profile.userId, state.items);
  if (profileChanged) await saveProfile(state.profile);
}

/** What the dashboard needs after any change. */
export function viewModel(state: PlanState) {
  const courses: Record<string, Course> = {};
  for (const i of state.items) {
    courses[i.courseCode] = getCourse(i.courseCode) ?? customCourse(i.courseCode, i.units);
  }
  const states = courseStates(state.profile, state.items);
  return {
    profile: state.profile,
    items: state.items,
    courses,
    report: checkRequirements(state.profile.major, state.items, state.profile.assignments),
    openSlots: plannableSlots(state.profile, state.items),
    states,
    itemStates: itemStates(state.profile, state.items),
    progress: degreeProgress(state.profile, state.items, states),
    /** Planned COLLEGE/PWR courses placed outside frosh/sophomore year against the timing rule, with the reason. */
    timingWarnings: Object.fromEntries(
      state.items
        .filter((i) => states[i.courseCode] === "planned")
        .map((i) => [i.courseCode, earlyOnlyIssue(i.courseCode, i, state.profile, state.items)] as const)
        .filter((x): x is readonly [string, string] => Boolean(x[1])),
    ) as Record<string, string>,
  };
}
export type ViewModel = ReturnType<typeof viewModel>;

export { similarCourses };

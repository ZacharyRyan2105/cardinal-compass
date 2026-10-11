import "server-only";
import { getCourse, normalizeCode } from "./catalog";
import { getPlan, getProfile, replacePlan, saveProfile } from "./db";
import { canPlace, findSlot, missingPrereqs, newId, plannableSlots, sameSlot, slotIndex, type Slot } from "./planner";
import { checkRequirements } from "./requirements";
import type { Course, PlanItem, Profile, Quarter } from "./types";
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
  if (!open.some((s) => sameSlot(s, slot))) return `${slotLabel(slot)} is in the past (or already logged as taken)`;
  return null;
}

/** Check a placement; split into hard errors vs. soft (hours) warnings. */
function judge(code: string, slot: Slot, items: PlanItem[], state: PlanState): { error?: string; warning?: string } {
  const opts = { targetHours: state.profile.targetHours, slots: [slot] };
  const strict = canPlace(code, slot, items, opts);
  if (!strict) return {};
  const relaxed = canPlace(code, slot, items, opts, true);
  if (relaxed) return { error: relaxed };
  return { warning: strict };
}

export function moveCourse(state: PlanState, codeIn: string, slot: Slot): OpResult {
  const code = normalizeCode(codeIn);
  const item = state.items.find((i) => i.courseCode === code);
  if (!item) return { ok: false, message: `${code} isn't in your plan.` };
  if (item.status === "taken") return { ok: false, message: `${code} is already taken, so it can't move.` };
  const bad = validSlot(state, slot);
  if (bad) return { ok: false, message: `Can't move ${code}: ${bad}.` };
  const others = state.items.filter((i) => i.id !== item.id);
  const { error, warning } = judge(code, slot, others, state);
  if (error) return { ok: false, message: `Can't move ${code} to ${slotLabel(slot)}: ${error}.` };
  // moving a course earlier than a planned course that requires it is fine; later than a dependent is not
  const dependents = others.filter((i) => getCourse(i.courseCode)?.prereqs.includes(code) && slotIndex(i) <= slotIndex(slot));
  if (dependents.length)
    return { ok: false, message: `Can't move ${code} to ${slotLabel(slot)}: ${dependents.map((d) => d.courseCode).join(", ")} require it first.` };
  item.year = slot.year;
  item.quarter = slot.quarter;
  return { ok: true, message: `Moved ${code} to ${slotLabel(slot)}.`, warning };
}

export function addCourse(state: PlanState, codeIn: string, slot?: Slot, rationale?: string): OpResult {
  const code = normalizeCode(codeIn);
  const course = getCourse(code);
  if (!course) return { ok: false, message: `${codeIn} isn't in the current Stanford catalog.` };
  if (state.items.some((i) => i.courseCode === code)) return { ok: false, message: `${code} is already in your plan.` };
  let target = slot;
  let warning: string | undefined;
  if (target) {
    const bad = validSlot(state, target);
    if (bad) return { ok: false, message: `Can't add ${code}: ${bad}.` };
    const j = judge(code, target, state.items, state);
    if (j.error) return { ok: false, message: `Can't add ${code} to ${slotLabel(target)}: ${j.error}.` };
    warning = j.warning;
  } else {
    const found = findSlot(code, state.items, { targetHours: state.profile.targetHours, slots: plannableSlots(state.profile, state.items), allowOverHours: true });
    if (!found) return { ok: false, message: `No quarter has room for ${code} (offered ${course.terms.join("/")}).` };
    target = found;
  }
  state.items.push({ id: newId(), userId: state.profile.userId, courseCode: code, year: target.year, quarter: target.quarter, status: "planned", rationale });
  const missing = missingPrereqs(code, new Set(state.items.map((i) => i.courseCode)));
  if (missing.length) warning = [warning, `prerequisite ${missing.join(", ")} isn't in the plan yet; add it to an earlier quarter`].filter(Boolean).join("; ");
  return { ok: true, message: `Added ${code} (${course.title}) to ${slotLabel(target)}.`, warning };
}

export function removeCourse(state: PlanState, codeIn: string): OpResult {
  const code = normalizeCode(codeIn);
  const item = state.items.find((i) => i.courseCode === code);
  if (!item) return { ok: false, message: `${code} isn't in your plan.` };
  if (item.status === "taken") return { ok: false, message: `${code} is a taken course; edit taken courses in your profile.` };
  state.items = state.items.filter((i) => i.id !== item.id);
  const report = checkRequirements(state.profile.major, state.items);
  const broke = report.missing.filter((m) => m.requirement.options?.includes(code) || m.requirement.subjects?.includes(code.split(" ")[0]));
  return {
    ok: true,
    message: `Removed ${code}.`,
    warning: broke.length ? `This leaves ${broke.map((b) => b.requirement.label).join(", ")} unmet.` : undefined,
  };
}

export function swapCourse(state: PlanState, oldIn: string, newIn: string, rationale?: string): OpResult {
  const oldCode = normalizeCode(oldIn);
  const item = state.items.find((i) => i.courseCode === oldCode);
  if (!item) return { ok: false, message: `${oldCode} isn't in your plan.` };
  if (item.status === "taken") return { ok: false, message: `${oldCode} is already taken.` };
  const slot = { year: item.year, quarter: item.quarter };
  const before = state.items;
  state.items = state.items.filter((i) => i.id !== item.id);
  let res = addCourse(state, newIn, slot, rationale ?? item.rationale);
  if (!res.ok) res = addCourse(state, newIn, undefined, rationale ?? item.rationale); // different quarter if needed
  if (!res.ok) {
    state.items = before;
    return { ok: false, message: `Couldn't swap: ${res.message}` };
  }
  return { ok: true, message: `Swapped ${oldCode} → ${res.message.replace(/^Added /, "")}`, warning: res.warning };
}

export function setTargetHours(state: PlanState, hours: number): OpResult {
  const h = Math.round(Math.min(70, Math.max(20, hours)));
  state.profile.targetHours = h;
  return { ok: true, message: `Set your max workload to ${h} hrs/week per quarter.` };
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
    const c = getCourse(i.courseCode);
    if (c) courses[c.code] = c;
  }
  return {
    profile: state.profile,
    items: state.items,
    courses,
    report: checkRequirements(state.profile.major, state.items),
    openSlots: plannableSlots(state.profile, state.items),
  };
}
export type ViewModel = ReturnType<typeof viewModel>;

export { similarCourses };

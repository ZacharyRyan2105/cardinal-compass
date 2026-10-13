import { currentQuarter, slotIndex } from "./planner";
import { checkRequirements } from "./requirements";
import type { PlanItem, Profile } from "./types";

/**
 * Course state relative to today:
 *  - completed:  taken in a quarter before the current one (or logged as taken, e.g. AP credit)
 *  - inProgress: scheduled in the current quarter of the student's current class year
 *  - planned:    future quarters
 */
export type CourseState = "completed" | "inProgress" | "planned";

/** State of one plan item (a repeatable course can be completed in one quarter and planned in another). */
export function itemState(profile: Pick<Profile, "classYear">, i: Pick<PlanItem, "year" | "quarter" | "status">): CourseState {
  const now = slotIndex({ year: profile.classYear, quarter: currentQuarter() });
  const at = slotIndex(i);
  return at === now ? "inProgress" : i.status === "taken" || at < now ? "completed" : "planned";
}

/** State per course code (for a repeated course: its latest instance). */
export function courseStates(profile: Pick<Profile, "classYear">, items: PlanItem[]): Record<string, CourseState> {
  const out: Record<string, CourseState> = {};
  for (const i of [...items].sort((a, b) => slotIndex(a) - slotIndex(b))) out[i.courseCode] = itemState(profile, i);
  return out;
}

/** State per plan item id. */
export function itemStates(profile: Pick<Profile, "classYear">, items: PlanItem[]): Record<string, CourseState> {
  return Object.fromEntries(items.map((i) => [i.id, itemState(profile, i)]));
}

export interface DegreeProgress {
  requiredUnits: number;
  completedUnits: number;
  inProgressUnits: number;
  plannedUnits: number; // whole plan: completed + in progress + planned
  completedPct: number; // completed units / required, 0-100
  plannedPct: number; // whole plan units / required, 0-100
  totalReqs: number;
  completedReqs: number; // requirements already satisfied by completed courses
  plannedReqs: number; // requirements satisfied once the whole plan is done
  /** Requirement ids already satisfied by completed courses alone. */
  doneReqIds: string[];
}

export function degreeProgress(profile: Profile, items: PlanItem[], states: Record<string, CourseState>): DegreeProgress {
  void states; // kept for callers; per-item state handles repeated courses
  const done = items.filter((i) => itemState(profile, i) === "completed");
  const current = items.filter((i) => itemState(profile, i) === "inProgress");
  const full = checkRequirements(profile.major, items, profile.assignments);
  const doneR = checkRequirements(profile.major, done, profile.assignments);
  const nowR = checkRequirements(profile.major, [...done, ...current], profile.assignments);
  const required = full.units.required;
  const pct = (u: number) => Math.min(100, Math.round((u / required) * 100));
  return {
    requiredUnits: required,
    completedUnits: doneR.units.planned,
    inProgressUnits: nowR.units.planned - doneR.units.planned,
    plannedUnits: full.units.planned,
    completedPct: pct(doneR.units.planned),
    plannedPct: pct(full.units.planned),
    totalReqs: full.totalCount,
    completedReqs: doneR.satisfiedCount,
    plannedReqs: full.satisfiedCount,
    doneReqIds: [...doneR.major, ...doneR.general].filter((s) => s.satisfied).map((s) => s.requirement.id),
  };
}

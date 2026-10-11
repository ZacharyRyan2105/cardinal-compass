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

export function courseStates(profile: Pick<Profile, "classYear">, items: PlanItem[]): Record<string, CourseState> {
  const now = slotIndex({ year: profile.classYear, quarter: currentQuarter() });
  const out: Record<string, CourseState> = {};
  for (const i of items) {
    const at = slotIndex(i);
    out[i.courseCode] = at === now ? "inProgress" : i.status === "taken" || at < now ? "completed" : "planned";
  }
  return out;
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
  const done = items.filter((i) => states[i.courseCode] === "completed");
  const current = items.filter((i) => states[i.courseCode] === "inProgress");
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

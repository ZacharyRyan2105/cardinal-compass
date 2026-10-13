import { CAREERS, COURSES, COURSE_MAP, CURATED_PREREQS, GENERAL_REQS, MAJOR_MAP, courseUnits } from "./catalog";
import { checkRequirements, type RequirementReport } from "./requirements";
import type { Course, PlanItem, Profile, Quarter, Requirement } from "./types";

/**
 * Scheduling engine shared by plan generation (Gemini or fallback) and chat edits.
 * Gemini decides WHAT to take and WHEN it would ideally go; this code enforces the hard
 * constraints: quarter offered, prerequisite order, units/hours caps, no duplicates.
 */

export const MAX_UNITS = 20;
export const MAX_COURSES = 5;

export interface Slot {
  year: number;
  quarter: Quarter;
}
const Q_ORDER: Record<Quarter, number> = { Aut: 0, Win: 1, Spr: 2, Sum: 3 };
export const slotIndex = (s: Slot) => (s.year - 1) * 4 + Q_ORDER[s.quarter];
export const sameSlot = (a: Slot, b: Slot) => a.year === b.year && a.quarter === b.quarter;

/** Current academic year start (Autumn). October 2026 -> 2026. */
export function academicYearStart(d = new Date()): number {
  return d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1;
}
/** Which quarter is in progress right now. */
export function currentQuarter(d = new Date()): Quarter {
  const m = d.getMonth(); // 0-11
  if (m >= 8 && m <= 11) return "Aut";
  if (m <= 2) return "Win";
  if (m <= 5) return "Spr";
  return "Sum";
}

export function allSlots(profile: Pick<Profile, "fiveYear" | "includeSummer">): Slot[] {
  const years = profile.fiveYear ? 5 : 4;
  const qs: Quarter[] = profile.includeSummer ? ["Aut", "Win", "Spr", "Sum"] : ["Aut", "Win", "Spr"];
  const out: Slot[] = [];
  for (let y = 1; y <= years; y++) for (const q of qs) out.push({ year: y, quarter: q });
  return out;
}

/** Slots the planner may fill: from the current quarter of the student's class year onward. */
export function plannableSlots(profile: Profile, items: PlanItem[]): Slot[] {
  const cq = currentQuarter();
  const start: Slot = { year: profile.classYear, quarter: cq === "Sum" ? "Aut" : cq };
  const startYear = cq === "Sum" ? profile.classYear + 1 : profile.classYear;
  const s0 = slotIndex({ ...start, year: startYear });
  // if the student already logged courses in the current quarter, treat it as locked
  const takenNow = items.some((i) => i.status === "taken" && i.year === startYear && i.quarter === start.quarter);
  return allSlots(profile).filter((s) => slotIndex(s) > s0 || (slotIndex(s) === s0 && !takenNow));
}

/** The student's graduation year: 4 (Senior Spring), or 5 when they chose a fifth year. */
export const gradYear = (profile: Pick<Profile, "fiveYear">) => (profile.fiveYear ? 5 : 4);

/** Quarters the planner may fill on its own: every remaining quarter through graduation (a 5-year plan graduates in year 5). */
export function autoSlots(profile: Profile, items: PlanItem[]): Slot[] {
  return plannableSlots(profile, items).filter((s) => s.year <= gradYear(profile));
}

export const hoursOf = (code: string, units?: number) => COURSE_MAP.get(code)?.hrsWeek ?? Math.round((units ?? 3) * 2.9);

export function slotLoad(items: PlanItem[], slot: Slot) {
  const here = items.filter((i) => sameSlot(i, slot));
  return {
    units: here.reduce((a, i) => a + courseUnits(i.courseCode, i.units), 0),
    hours: here.reduce((a, i) => a + hoursOf(i.courseCode, i.units), 0),
    count: here.length,
  };
}

/** In-plan prerequisites of `code` (prereq lists are parsed from descriptions; treated as "if planned, must come first"). */
export function planPrereqs(code: string, planCodes: Set<string>): string[] {
  return (COURSE_MAP.get(code)?.prereqs ?? []).filter((p) => planCodes.has(p) && p !== code);
}

export interface Desired {
  code: string;
  rationale?: string;
  preferred?: Slot;
}

export interface FitOptions {
  targetHours: number;
  slots: Slot[];
  /** allow exceeding hours target (still respects units) when nothing else fits */
  allowOverHours?: boolean;
  /** when set, enforce the frosh/sophomore timing of COLLEGE and PWR courses (see earlyOnlyIssue) */
  profile?: Profile;
}

/** General requirement a frosh/sophomore-only course belongs to: COLLEGE courses, PWR 1, PWR 2. */
function earlyOnlyReq(code: string): { id: string; name: string } | null {
  if (code.startsWith("COLLEGE ")) return { id: "college", name: "COLLEGE" };
  if (code === "PWR 1" || /^PWR 1[A-Z]/.test(code)) return { id: "pwr1", name: "PWR 1" };
  if (code === "PWR 2" || /^PWR 2[A-Z]/.test(code)) return { id: "pwr2", name: "PWR 2" };
  return null;
}

/**
 * COLLEGE and PWR courses belong in frosh or sophomore year. The exception: a junior or older student
 * whose matching requirement isn't met yet may take one in any remaining quarter. Returns why `code`
 * can't go in `slot`, or null when it can.
 */
export function earlyOnlyIssue(code: string, slot: Slot, profile: Profile, items: Pick<PlanItem, "courseCode" | "units">[]): string | null {
  const req = earlyOnlyReq(code);
  if (!req || slot.year <= 2) return null;
  const others = items.filter((i) => i.courseCode !== code);
  const met = checkRequirements(profile.major, others, profile.assignments).general.find((s) => s.requirement.id === req.id)?.satisfied;
  if (profile.classYear >= 3 && !met) return null;
  return met
    ? `${req.name} courses are for frosh and sophomore year, and your ${req.name} requirement is already met`
    : `${req.name} courses are for frosh and sophomore year, so plan ${code} in year 1 or 2`;
}

/** Can `code` go in `slot` given the current items? Returns reason when not. */
export function canPlace(code: string, slot: Slot, items: PlanItem[], opts: FitOptions, ignoreHours = false): string | null {
  const c = COURSE_MAP.get(code);
  if (c && c.terms.length && !c.terms.includes(slot.quarter)) return `${code} isn't offered in ${slot.quarter}`;
  const load = slotLoad(items, slot);
  const units = courseUnits(code);
  if (load.count >= MAX_COURSES) return "quarter already has 5 courses";
  if (load.units + units > MAX_UNITS) return `would exceed ${MAX_UNITS} units`;
  if (!ignoreHours && load.hours + hoursOf(code) > opts.targetHours) return `would push the quarter over your ${opts.targetHours} hrs/week target`;
  if (items.some((i) => i.courseCode === code && sameSlot(i, slot))) return `${code} is already in that quarter`;
  if (opts.profile) {
    if (c?.offeredNote) return `${code} can't be scheduled automatically (${c.offeredNote.toLowerCase()})`;
    const early = earlyOnlyIssue(code, slot, opts.profile, items);
    if (early) return early;
  }
  const planCodes = new Set(items.map((i) => i.courseCode));
  for (const p of planPrereqs(code, planCodes)) {
    const pre = items.find((i) => i.courseCode === p)!;
    if (slotIndex(pre) >= slotIndex(slot)) return `prerequisite ${p} is scheduled in the same or a later quarter`;
  }
  return null;
}

let idCounter = 0;
export const newId = () => `${Date.now().toString(36)}-${(idCounter++).toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** Earliest valid slot for code (optionally trying `preferred` first). */
export function findSlot(code: string, items: PlanItem[], opts: FitOptions, preferred?: Slot): Slot | null {
  const order = preferred
    ? [...opts.slots].sort((a, b) => Math.abs(slotIndex(a) - slotIndex(preferred)) - Math.abs(slotIndex(b) - slotIndex(preferred)))
    : opts.slots;
  for (const s of order) if (!canPlace(code, s, items, opts)) return s;
  if (opts.allowOverHours) {
    // overflow: least-loaded valid quarter, but never above 120% of the hours target
    const ok = order
      .filter((s) => !canPlace(code, s, items, opts, true))
      .map((s) => ({ s, hours: slotLoad(items, s).hours + hoursOf(code) }))
      .filter((x) => x.hours <= opts.targetHours * 1.2)
      .sort((a, b) => a.hours - b.hours);
    if (ok.length) return ok[0].s;
  }
  return null;
}

/**
 * Place desired courses into the plan around existing items, in the given priority order (COLLEGE/PWR first).
 * Before placing a course, any of its prerequisites that are also desired get placed first.
 */
export function placeAll(existing: PlanItem[], desired: Desired[], opts: FitOptions, userId: string) {
  const items = [...existing];
  const skipped: { code: string; reason: string }[] = [];
  const have = new Set(items.map((i) => i.courseCode));
  const byCode = new Map(desired.map((d) => [d.code, d]));
  const allCodes = new Set([...have, ...byCode.keys()]);
  const visiting = new Set<string>();

  const place = (d: Desired) => {
    if (have.has(d.code) || visiting.has(d.code)) return;
    visiting.add(d.code);
    for (const p of planPrereqs(d.code, allCodes)) {
      const pre = byCode.get(p);
      if (pre) place(pre);
    }
    if (!COURSE_MAP.has(d.code)) {
      skipped.push({ code: d.code, reason: "not in the current catalog" });
      return;
    }
    const slot = findSlot(d.code, items, opts, d.preferred);
    if (!slot) {
      skipped.push({ code: d.code, reason: "no quarter had room" });
      return;
    }
    items.push({ id: newId(), userId, courseCode: d.code, year: slot.year, quarter: slot.quarter, status: "planned", rationale: d.rationale });
    have.add(d.code);
  };
  // COLLEGE/PWR courses only fit in frosh/sophomore year, so they claim those quarters before major courses fill them
  const early = (d: Desired) => (earlyOnlyReq(d.code) ? 0 : 1);
  [...desired].sort((a, b) => early(a) - early(b)).forEach(place);
  return { items, skipped };
}

/** Curated prerequisites of `code` that aren't in `have` (recursively), earliest first. */
export function missingPrereqs(code: string, have: Set<string>, seen = new Set<string>()): string[] {
  const out: string[] = [];
  for (const group of CURATED_PREREQS.get(code) ?? []) {
    if (group.some((p) => have.has(p) || seen.has(p))) continue; // any one alternative satisfies the group
    const p = group[0];
    seen.add(p);
    out.push(...missingPrereqs(p, have, seen), p);
  }
  return out;
}

/** Insert missing curated prerequisites right before the course that needs them. */
export function withPrereqs(desired: Desired[], have: Set<string>): Desired[] {
  const out: Desired[] = [];
  const included = new Set([...have, ...desired.map((d) => d.code)]);
  for (const d of desired) {
    for (const p of missingPrereqs(d.code, included)) {
      included.add(p);
      out.push({ code: p, rationale: `Prerequisite for ${d.code}.` });
    }
    out.push(d);
  }
  return out;
}

// ---------- candidate selection (shared by Gemini prompt + fallback) ----------

export function careerFor(profile: Profile) {
  return CAREERS.find((c) => c.id === profile.career);
}

function relevance(c: Course, skills: string[], starred: string[]): number {
  const s = new Set(skills.map((x) => x.toLowerCase()));
  let score = c.skills.filter((k) => s.has(k.toLowerCase())).length * 3;
  if (c.instructors.some((i) => starred.includes(i))) score += 4;
  score += c.ways.length * 0.5;
  score -= c.difficulty * 0.3;
  return score;
}

/** Courses that could fill an unsatisfied requirement, best first. */
export function candidatesFor(req: Requirement, profile: Profile, exclude: Set<string>, limit = 8): Course[] {
  const career = careerFor(profile);
  const skills = career?.skills ?? [];
  let pool: Course[];
  if (req.options) pool = req.options.map((o) => COURSE_MAP.get(o)).filter(Boolean) as Course[];
  else if (req.subjects) {
    const reserved = new Set((MAJOR_MAP.get(profile.major)?.requirements ?? []).flatMap((r) => r.options ?? []));
    pool = COURSES.filter((c) => {
      if (reserved.has(c.code) || c.unitsMax < 3) return false;
      const n = parseInt(c.number) || 0;
      return req.subjects!.includes(c.subject) && (req.minNumber == null || n >= req.minNumber) && (req.maxNumber == null || n <= req.maxNumber);
    });
  } else if (req.ways) pool = COURSES.filter((c) => c.ways.includes(req.ways!) && (parseInt(c.number) || 0) < 200);
  else pool = [];
  // requirement alternatives that aren't offered this year / are graduate-level (offeredNote) are never auto-picked
  pool = pool.filter((c) => !exclude.has(c.code) && c.terms.length > 0 && !c.offeredNote);
  if (req.options) return pool; // keep listed order (canonical sequence)
  return pool.sort((a, b) => relevance(b, skills, profile.starredProfessors) - relevance(a, skills, profile.starredProfessors)).slice(0, limit);
}

/** Deterministic plan: priority courses, major requirements (intro first), general ed, then career electives to the unit total. */
export function fallbackDesired(profile: Profile, items: PlanItem[]): Desired[] {
  const have = new Set(items.map((i) => i.courseCode));
  const desired: Desired[] = [];
  const add = (code: string, rationale: string) => {
    if (!have.has(code) && !desired.some((d) => d.code === code)) desired.push({ code, rationale });
  };
  profile.priorityCourses.forEach((c) => {
    missingPrereqs(c, new Set([...have, ...desired.map((d) => d.code)])).forEach((p) => add(p, `Prerequisite for your must-take ${c}.`));
    add(c, "One of your must-take courses.");
  });

  const simulate = () => checkRequirements(profile.major, [...items, ...desired.map((d) => ({ courseCode: d.code }))], profile.assignments);
  const fill = (statuses: RequirementReport["major"]) => {
    const picks: { code: string; rationale: string }[] = [];
    for (const s of statuses) {
      if (s.satisfied) continue;
      const need = (s.requirement.count ?? 1) - s.matched.length;
      const taken = new Set([...have, ...desired.map((d) => d.code), ...picks.map((p) => p.code)]);
      candidatesFor(s.requirement, profile, taken, need)
        .slice(0, need)
        .forEach((c) => picks.push({ code: c.code, rationale: `Fulfills ${s.requirement.label}.` }));
    }
    return picks;
  };
  const num = (c: string) => parseInt(c.split(" ").pop() ?? "", 10) || 0;
  fill(simulate().major)
    .sort((a, b) => num(a.code) - num(b.code))
    .forEach((p) => add(p.code, p.rationale));
  fill(simulate().general).forEach((p) => add(p.code, p.rationale));

  // career courses, then career-relevant major electives, until the degree's unit total
  const career = careerFor(profile);
  const required = simulate().units.required;
  for (const code of career?.courses ?? []) {
    if (simulate().units.planned >= required) break;
    add(code, `Builds skills for ${career!.title}.`);
  }
  const subjects = new Set((MAJOR_MAP.get(profile.major)?.requirements ?? []).flatMap((r) => r.subjects ?? []));
  if (simulate().units.planned < required) {
    const extra = candidatesFor({ id: "x", label: "elective", category: "", subjects: [...subjects], minNumber: 100 }, profile, new Set([...have, ...desired.map((d) => d.code)]), 12);
    for (const c of extra) {
      if (simulate().units.planned >= required) break;
      add(c.code, career ? `Elective that builds ${career.title} skills.` : "Major elective.");
    }
  }
  return desired;
}

export function summarizeLoad(items: PlanItem[], profile: Profile) {
  return allSlots(profile).map((s) => ({ ...s, ...slotLoad(items, s) }));
}

export function majorName(id: string) {
  return MAJOR_MAP.get(id)?.name ?? id;
}

export function genReqs() {
  return GENERAL_REQS;
}

export type { RequirementReport };

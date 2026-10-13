import { COURSE_MAP, GENERAL_REQS, MAJOR_MAP, REPEATABLE, courseUnits } from "./catalog";
import { ELECTIVE_BUCKET, UNAPPLIED_BUCKET, type Assignment, type PlanItem, type Requirement, type RequirementStatus } from "./types";

/**
 * Deterministic degree-requirement checker. The AI proposes plans; this decides what is
 * actually satisfied. Major requirements consume courses (no double counting within the
 * major); a course can count toward at most 2 WAYS; major courses may also satisfy WAYS.
 *
 * Students can override the automatic matching per course (Requirements page). Overrides are
 * only honored when the course is eligible for the target requirement.
 */

function numberOf(code: string): number {
  return parseInt(code.split(" ").pop() ?? "", 10) || 0;
}

function candidates(req: Requirement, codes: string[]): string[] {
  if (req.options) return codes.filter((c) => req.options!.includes(c));
  if (req.subjects) {
    return codes.filter((c) => {
      const subj = c.slice(0, c.lastIndexOf(" "));
      const n = numberOf(c);
      return req.subjects!.includes(subj) && (req.minNumber == null || n >= req.minNumber) && (req.maxNumber == null || n <= req.maxNumber);
    });
  }
  if (req.ways) return codes.filter((c) => COURSE_MAP.get(c)?.ways.includes(req.ways!));
  return [];
}

/** Eligible if the catalog says so; custom (off-catalog) courses may be assigned to any WAYS by hand. */
export const isEligible = (req: Requirement, code: string) => candidates(req, [code]).length > 0 || (Boolean(req.ways) && !COURSE_MAP.has(code));

function status(req: Requirement, matched: string[]): RequirementStatus {
  const need = req.count ?? 1;
  return {
    requirement: req,
    satisfied: matched.length >= need,
    progress: Math.min(1, matched.length / need),
    matched,
    detail: `${Math.min(matched.length, need)}/${need}`,
  };
}

export interface RequirementReport {
  major: RequirementStatus[];
  general: RequirementStatus[];
  units: { planned: number; required: number };
  satisfiedCount: number;
  totalCount: number;
  missing: RequirementStatus[];
  /** Courses counting only toward total units. */
  electives: string[];
  /** Courses the student chose not to apply to the degree (excluded from units). */
  unapplied: string[];
  /** Per course: bucket ids it may be moved to (requirement ids + elective + none). */
  eligible: Record<string, string[]>;
  /** The manual overrides that are in effect (for courses in the plan). */
  manual: Record<string, Assignment>;
}

export function requirementsFor(majorId: string): Requirement[] {
  return [...(MAJOR_MAP.get(majorId)?.requirements ?? []), ...GENERAL_REQS];
}

export function checkRequirements(
  majorId: string,
  items: (Pick<PlanItem, "courseCode" | "units"> & Partial<Pick<PlanItem, "status" | "year" | "quarter">>)[],
  assignments: Record<string, Assignment> = {},
): RequirementReport {
  // Match completed courses first, then earlier quarters, so a requirement already met by a
  // completed course doesn't get "filled" by a planned one (e.g. COLLEGE 101 vs. a planned COLLEGE 103).
  const Q: Record<string, number> = { Aut: 0, Win: 1, Spr: 2, Sum: 3 };
  const rank = (i: (typeof items)[number]) => (i.status === "taken" ? 0 : 1) * 100 + (i.year ?? 9) * 4 + (i.quarter ? Q[i.quarter] : 3);
  const codes = [...new Set([...items].sort((a, b) => rank(a) - rank(b)).map((i) => i.courseCode))];
  const spec = MAJOR_MAP.get(majorId);
  const majorReqs = spec?.requirements ?? [];
  const allReqs = [...majorReqs, ...GENERAL_REQS];
  const reqById = new Map(allReqs.map((r) => [r.id, r]));

  // effective manual overrides: only for planned courses and eligible targets
  const manual: Record<string, Assignment> = {};
  for (const code of codes) {
    const a = assignments[code];
    if (!a) continue;
    const eff: Assignment = {};
    if (a.req === ELECTIVE_BUCKET || a.req === UNAPPLIED_BUCKET) eff.req = a.req;
    else if (a.req && reqById.get(a.req) && !reqById.get(a.req)!.ways && isEligible(reqById.get(a.req)!, code)) eff.req = a.req;
    if (a.ways) eff.ways = a.ways.filter((w) => reqById.get(w)?.ways && isEligible(reqById.get(w)!, code)).slice(0, 2);
    if (eff.req !== undefined || eff.ways !== undefined) manual[code] = eff;
  }
  const unapplied = codes.filter((c) => manual[c]?.req === UNAPPLIED_BUCKET);
  const counted = codes.filter((c) => manual[c]?.req !== UNAPPLIED_BUCKET);
  const pinnedReq = (c: string) => manual[c]?.req; // undefined = automatic

  // --- non-WAYS requirements: pinned courses first, then automatic matching ---
  const matched = new Map<string, string[]>();
  const fill = (reqs: Requirement[], consumed: Set<string>) => {
    for (const r of reqs) {
      const pinned = counted.filter((c) => pinnedReq(c) === r.id);
      pinned.forEach((c) => consumed.add(c));
      matched.set(r.id, pinned);
    }
    // specific option lists before open subject-range electives
    const ordered = [...reqs].sort((a, b) => Number(!!a.subjects) - Number(!!b.subjects));
    for (const r of ordered) {
      const have = matched.get(r.id)!;
      const need = (r.count ?? 1) - have.length;
      if (need <= 0) continue;
      const pool = candidates(r, counted).filter((c) => !consumed.has(c) && pinnedReq(c) === undefined);
      const take = pool.slice(0, need);
      take.forEach((c) => consumed.add(c));
      matched.set(r.id, [...have, ...take]);
    }
  };
  fill(majorReqs, new Set());
  fill(GENERAL_REQS.filter((r) => !r.ways), new Set());

  // --- WAYS: explicit choices first, then automatic (max 2 WAYS per course) ---
  const waysReqs = GENERAL_REQS.filter((r) => r.ways);
  const waysUse = new Map<string, number>();
  for (const r of waysReqs) matched.set(r.id, []);
  for (const c of counted) {
    for (const w of manual[c]?.ways ?? []) {
      matched.get(w)!.push(c);
      waysUse.set(c, (waysUse.get(c) ?? 0) + 1);
    }
  }
  for (const r of waysReqs) {
    const have = matched.get(r.id)!;
    const need = (r.count ?? 1) - have.length;
    if (need <= 0) continue;
    const pool = candidates(r, counted).filter((c) => manual[c]?.ways === undefined && !have.includes(c) && (waysUse.get(c) ?? 0) < 2); // catalog tags only
    // prefer courses that carry fewer WAYS so multi-WAYS courses stay available
    pool.sort((a, b) => (COURSE_MAP.get(a)?.ways.length ?? 0) - (COURSE_MAP.get(b)?.ways.length ?? 0));
    const take = pool.slice(0, need);
    take.forEach((c) => waysUse.set(c, (waysUse.get(c) ?? 0) + 1));
    matched.set(r.id, [...have, ...take]);
  }

  const nonWaysUsed = new Set(allReqs.filter((r) => !r.ways).flatMap((r) => matched.get(r.id) ?? []));
  const electives = counted.filter((c) => !nonWaysUsed.has(c));

  const eligible: Record<string, string[]> = {};
  for (const c of codes) eligible[c] = [...allReqs.filter((r) => isEligible(r, c)).map((r) => r.id), ELECTIVE_BUCKET, UNAPPLIED_BUCKET];

  const major = majorReqs.map((r) => status(r, matched.get(r.id) ?? []));
  const general = GENERAL_REQS.map((r) => status(r, matched.get(r.id) ?? []));
  // repeatable courses (e.g. ATHLETIC 10) count each time, up to their unit cap
  const repeatUnits: Record<string, number> = {};
  const units = items
    .filter((i) => !unapplied.includes(i.courseCode))
    .reduce((sum, i) => {
      const u = courseUnits(i.courseCode, i.units);
      const cap = REPEATABLE[i.courseCode]?.maxUnits;
      if (cap == null) return sum + u;
      const add = Math.max(0, Math.min(u, cap - (repeatUnits[i.courseCode] ?? 0)));
      repeatUnits[i.courseCode] = (repeatUnits[i.courseCode] ?? 0) + add;
      return sum + add;
    }, 0);
  const all = [...major, ...general];
  return {
    major,
    general,
    units: { planned: units, required: spec?.totalUnits ?? 180 },
    satisfiedCount: all.filter((s) => s.satisfied).length,
    totalCount: all.length,
    missing: all.filter((s) => !s.satisfied),
    electives,
    unapplied,
    eligible,
    manual,
  };
}

/** Plain-text summary for AI prompts. */
export function requirementsSummary(report: RequirementReport): string {
  const line = (s: RequirementStatus) =>
    `${s.satisfied ? "✓" : "✗"} ${s.requirement.label} [${s.detail}]${s.matched.length ? " via " + s.matched.join(", ") : ""}` +
    (!s.satisfied && s.requirement.options ? ` — options: ${s.requirement.options.join(", ")}` : "") +
    (!s.satisfied && s.requirement.subjects ? ` — any ${s.requirement.subjects.join("/")} course numbered ${s.requirement.minNumber ?? 0}+` : "") +
    (!s.satisfied && s.requirement.ways ? ` — any course tagged ${s.requirement.ways}` : "");
  return [
    `Units: ${report.units.planned}/${report.units.required}`,
    "MAJOR:",
    ...report.major.map(line),
    "GENERAL EDUCATION:",
    ...report.general.map(line),
    report.unapplied.length ? `Not applied to degree (student's choice): ${report.unapplied.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

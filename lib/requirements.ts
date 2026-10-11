import { COURSE_MAP, GENERAL_REQS, MAJOR_MAP, courseUnits } from "./catalog";
import type { PlanItem, Requirement, RequirementStatus } from "./types";

/**
 * Deterministic degree-requirement checker. Gemini proposes plans; this decides what is
 * actually satisfied. Major requirements consume courses (no double counting within the
 * major); WAYS allow a course to count toward at most 2 WAYS; major courses may also
 * satisfy WAYS (as at Stanford).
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
}

export function checkRequirements(majorId: string, items: Pick<PlanItem, "courseCode" | "units">[]): RequirementReport {
  const codes = [...new Set(items.map((i) => i.courseCode))];
  const spec = MAJOR_MAP.get(majorId);

  // --- major: specific option lists first, then subject-range electives ---
  const consumed = new Set<string>();
  const majorReqs = spec?.requirements ?? [];
  const ordered = [...majorReqs].sort((a, b) => Number(!!a.subjects) - Number(!!b.subjects));
  const majorStatus = new Map<string, RequirementStatus>();
  for (const req of ordered) {
    const pool = candidates(req, codes).filter((c) => !consumed.has(c));
    const take = pool.slice(0, req.count ?? 1);
    take.forEach((c) => consumed.add(c));
    majorStatus.set(req.id, status(req, take));
  }

  // --- general education ---
  const waysUse = new Map<string, number>();
  const general: RequirementStatus[] = [];
  for (const req of GENERAL_REQS) {
    if (req.ways) {
      const pool = candidates(req, codes).filter((c) => (waysUse.get(c) ?? 0) < 2);
      // prefer courses that carry fewer WAYS so multi-WAYS courses stay available
      pool.sort((a, b) => (COURSE_MAP.get(a)?.ways.length ?? 0) - (COURSE_MAP.get(b)?.ways.length ?? 0));
      const take = pool.slice(0, req.count ?? 1);
      take.forEach((c) => waysUse.set(c, (waysUse.get(c) ?? 0) + 1));
      general.push(status(req, take));
    } else {
      general.push(status(req, candidates(req, codes).slice(0, req.count ?? 1)));
    }
  }

  const major = majorReqs.map((r) => majorStatus.get(r.id)!);
  const planned = items.reduce((sum, i) => sum + courseUnits(i.courseCode, i.units), 0);
  const all = [...major, ...general];
  return {
    major,
    general,
    units: { planned, required: spec?.totalUnits ?? 180 },
    satisfiedCount: all.filter((s) => s.satisfied).length,
    totalCount: all.length,
    missing: all.filter((s) => !s.satisfied),
  };
}

/** Plain-text summary for Gemini prompts. */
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
  ].join("\n");
}

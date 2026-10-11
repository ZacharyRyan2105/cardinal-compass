/**
 * How Cardinal Compass calculates projected hours/week.
 *
 * "Hours/week" = TOTAL weekly time: lecture + section/lab + homework + studying.
 *
 *   hrs/week ≈ units × rate
 *   rate = 2.9 (base, fit to OnCourse course-evaluation hours; ≈ Stanford's "1 unit ≈ 3 hrs" guideline)
 *        + 0.8  if the course has programming assignments
 *        + 0.7  if it is lab / design / build / project heavy
 *        + 0.3  if it is proof / theory heavy
 *        + 0.2  for 100-level, +0.4 for 200-level
 *        − 0.3  for intro (< 50) courses
 *        − 0.6  for seminar / discussion / reading / language-practice formats
 *        + subject offset learned from the reference table (data/course-hours.json)
 *
 * Reference courses use their table values directly. Gemini estimates the rest by
 * analogy to the closest reference anchors and is given this formula as a prior
 * (see scripts/enrich-with-gemini.ts). Without a Gemini key, the formula alone is used.
 */
import referenceTable from "@/data/course-hours.json";

export interface ReferenceHours {
  code: string;
  hrsWeek: number;
  hrsLow: number;
  hrsHigh: number;
  difficulty: number;
  skills: string[];
}
export const REFERENCE: ReferenceHours[] = referenceTable.courses;
export const REFERENCE_BY_CODE = new Map(REFERENCE.map((r) => [r.code, r]));

const SIGNALS: { re: RegExp; delta: number; label: string }[] = [
  { re: /program|coding|software|python|c\+\+|java\b|implement|assignments? in (c|python)/i, delta: 0.8, label: "programming" },
  { re: /\blab\b|laboratory|design project|prototype|build|fabricat|machin|hands-on|capstone|team project/i, delta: 0.7, label: "lab/project" },
  { re: /proof|theorem|rigorous|formal|theory of/i, delta: 0.3, label: "proofs/theory" },
  { re: /seminar|discussion|reading|conversation|workshop|colloquium|film|s\/nc|introductory survey/i, delta: -0.6, label: "seminar/reading" },
];

export interface FormulaParts {
  base: number;
  adjustments: { label: string; delta: number }[];
  rate: number;
  hrsWeek: number;
}

/** Units a typical student takes: max units, except wide-range courses (theses, research, 1-18u) count as ≤4. */
export function typicalUnits(c: { unitsMin: number; unitsMax: number }): number {
  if (!c.unitsMax) return 3;
  return c.unitsMax - c.unitsMin >= 3 ? Math.max(c.unitsMin, Math.min(4, c.unitsMax)) : c.unitsMax;
}

export function formulaHours(
  c: { subject: string; number: string; unitsMin?: number; unitsMax: number; title: string; description: string },
  subjectOffset = 0,
): FormulaParts {
  const text = `${c.title} ${c.description}`;
  const n = parseInt(c.number, 10) || 0;
  const adjustments: { label: string; delta: number }[] = [];
  for (const s of SIGNALS) if (s.re.test(text)) adjustments.push({ label: s.label, delta: s.delta });
  if (n >= 200) adjustments.push({ label: "200-level", delta: 0.4 });
  else if (n >= 100) adjustments.push({ label: "100-level", delta: 0.2 });
  else if (n < 50) adjustments.push({ label: "intro", delta: -0.3 });
  if (subjectOffset) adjustments.push({ label: `${c.subject} calibration`, delta: subjectOffset });
  const rate = Math.max(1.0, 2.9 + adjustments.reduce((a, b) => a + b.delta, 0));
  const units = typicalUnits({ unitsMin: c.unitsMin ?? c.unitsMax, unitsMax: c.unitsMax });
  return { base: 2.9, adjustments, rate, hrsWeek: Math.round(units * rate) };
}

/** Per-subject offset so the formula matches the reference table on average. */
export function subjectOffsets(
  catalog: Map<string, { subject: string; number: string; unitsMax: number; title: string; description: string }>,
): Record<string, number> {
  const diffs: Record<string, number[]> = {};
  for (const r of REFERENCE) {
    const c = catalog.get(r.code);
    if (!c || !c.unitsMax) continue;
    const predicted = formulaHours(c).rate;
    const actual = r.hrsWeek / c.unitsMax;
    (diffs[c.subject] ??= []).push(actual - predicted);
  }
  const out: Record<string, number> = {};
  for (const [subj, d] of Object.entries(diffs)) {
    // shrink toward 0 when we have few anchors for a subject
    const mean = d.reduce((a, b) => a + b, 0) / d.length;
    out[subj] = Math.round(mean * (d.length / (d.length + 2)) * 100) / 100;
  }
  return out;
}

/** Text block given to Gemini prompts so it can explain workload the same way. */
export const HOURS_METHOD_PROMPT = `Projected hours/week = TOTAL weekly time (lecture + section + homework + studying).
Rule of thumb: hrs/week ≈ units × rate, rate ≈ 2.9, +0.8 programming, +0.7 lab/design/project, +0.3 proofs,
+0.2 (100-level) / +0.4 (200-level), −0.3 intro, −0.6 seminar/discussion. Reference courses (real student-reported
medians) override the formula. A sustainable quarter is roughly 35–50 total hrs/week; above ~55 is heavy.`;

export function workloadLevel(totalHours: number, target: number): "light" | "balanced" | "heavy" | "overload" {
  if (totalHours === 0) return "light";
  if (totalHours > target * 1.15) return "overload";
  if (totalHours > target * 0.92) return "heavy";
  if (totalHours < target * 0.55) return "light";
  return "balanced";
}

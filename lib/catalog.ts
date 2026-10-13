import coursesJson from "@/data/courses.json";
import waysJson from "@/data/ways.json";
import careersJson from "@/data/careers.json";
import cs from "@/data/majors/cs.json";
import mse from "@/data/majors/mse.json";
import econ from "@/data/majors/econ.json";
import econbs from "@/data/majors/econbs.json";
import me from "@/data/majors/me.json";
import humbio from "@/data/majors/humbio.json";
import symsys from "@/data/majors/symsys.json";
import datasci from "@/data/majors/datasci.json";
import ee from "@/data/majors/ee.json";
import bio from "@/data/majors/bio.json";
import bioe from "@/data/majors/bioe.json";
import psych from "@/data/majors/psych.json";
import design from "@/data/majors/design.json";
import polisci from "@/data/majors/polisci.json";
import ir from "@/data/majors/ir.json";
import publpol from "@/data/majors/publpol.json";
import english from "@/data/majors/english.json";
import math from "@/data/majors/math.json";
import prereqOverrides from "@/data/prereq-overrides.json";
import { typicalUnits } from "./hours";
import type { Course, MajorSpec, Requirement } from "./types";

/** Static reference data bundled with the app (built by `npm run data`). */
export const COURSES = coursesJson as Course[];
export const COURSE_MAP = new Map(COURSES.map((c) => [c.code, c]));

/**
 * Curated "must actually take first" prerequisites (overrides file + sequences), used to auto-add
 * missing prereqs. Each entry is a group of alternatives: any one course in the group satisfies it.
 */
export const CURATED_PREREQS = new Map<string, string[][]>();

// Merge curated prerequisite chains + implicit sequences (ME 170A -> 170B, SPANLANG 1 -> 2).
for (const c of COURSES) {
  const override = (prereqOverrides.prereqs as Record<string, (string | string[])[]>)[c.code];
  const groups: string[][] = (override ?? []).map((g) => (Array.isArray(g) ? g : [g]));
  // implicit sequence rules only when the overrides file doesn't define the course explicitly
  const seq = override ? null : c.number.match(/^(\d+)([B-E])$/);
  if (seq) groups.push([`${c.subject} ${seq[1]}${String.fromCharCode(seq[2].charCodeAt(0) - 1)}`]);
  const lang = override || !c.subject.endsWith("LANG") ? null : c.number.match(/^([23])$/);
  if (lang) groups.push([`${c.subject} ${Number(lang[1]) - 1}`]);
  const curated = groups.map((g) => g.filter((p) => COURSE_MAP.has(p) && p !== c.code)).filter((g) => g.length);
  if (curated.length) CURATED_PREREQS.set(c.code, curated);
  const extra = curated.flat();
  for (const p of extra) if (COURSE_MAP.has(p) && !c.prereqs.includes(p)) c.prereqs.push(p);
  c.prereqs = c.prereqs.filter((p) => COURSE_MAP.has(p)); // drop renamed/retired codes
}
export const MAJORS = [cs, mse, econ, econbs, me, humbio, symsys, datasci, ee, bio, bioe, psych, design, polisci, ir, publpol, english, math] as MajorSpec[];
export const MAJOR_MAP = new Map(MAJORS.map((m) => [m.id, m]));
export const GENERAL_REQS = waysJson.requirements as Requirement[];

export interface Career {
  id: string;
  title: string;
  soc: string;
  industry: string;
  majors: string[];
  skills: string[];
  courses: string[];
  timing: string;
}
export const CAREERS = careersJson.careers as Career[];
export const INDUSTRIES = careersJson.industries as string[];
export const CIP = careersJson.cip as Record<string, string>;

export function getCourse(code: string): Course | undefined {
  return COURSE_MAP.get(normalizeCode(code));
}

/** "cs106b" / "CS106B" / "cs 106b" / "MSE 120" -> "CS 106B" / "MS&E 120" */
export function normalizeCode(input: string): string {
  const s = input.trim().toUpperCase().replace(/\s+/g, " ");
  if (COURSE_MAP.has(s)) return s;
  const m = s.match(/^([A-Z&]+)\s?(\d+[A-Z]*)$/);
  if (!m) return s;
  const subj = m[1] === "MSE" || m[1] === "MS&E" ? "MS&E" : m[1];
  return `${subj} ${m[2]}`;
}

export function searchCourses(q: string, limit = 20): Course[] {
  const query = q.trim().toLowerCase();
  if (!query) return [];
  const norm = normalizeCode(q).toLowerCase();
  const scored: [number, Course][] = [];
  for (const c of COURSES) {
    const code = c.code.toLowerCase();
    let score = 0;
    if (code === norm) score = 100;
    else if (code.startsWith(norm)) score = 60;
    else if (code.replace(" ", "").startsWith(query.replace(/\s/g, ""))) score = 55;
    else if (c.title.toLowerCase().includes(query)) score = 30;
    else if (c.skills.some((s) => s.toLowerCase().includes(query))) score = 15;
    else if (c.instructors.some((i) => i.toLowerCase().includes(query))) score = 12;
    if (score) scored.push([score - (parseInt(c.number) || 0) / 1000, c]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map((x) => x[1]);
}

export { REPEATABLE, repeatable } from "./repeatable";

export function courseUnits(code: string, override?: number): number {
  if (override) return override;
  const c = getCourse(code);
  return c ? typicalUnits(c) : 3;
}

/**
 * Stand-in for a course that isn't in the Stanford catalog (e.g. from a student's upload).
 * Units come from the sheet; hours use the formula's base rate.
 */
export function customCourse(code: string, units = 3): Course {
  const i = code.lastIndexOf(" ");
  return {
    code,
    subject: i > 0 ? code.slice(0, i) : code,
    number: i > 0 ? code.slice(i + 1) : "",
    title: "Custom course (not in the Stanford catalog)",
    description: "Added from your uploaded plan. Course details, WAYS, and workload aren't available from ExploreCourses.",
    unitsMin: units,
    unitsMax: units,
    ways: [],
    terms: [],
    instructors: [],
    prereqs: [],
    prereqText: "",
    hrsWeek: Math.max(1, Math.round(units * 2.9)),
    hrsLow: Math.max(1, Math.round(units * 2)),
    hrsHigh: Math.round(units * 3.8),
    difficulty: 2,
    skills: [],
    hoursSource: "formula",
    custom: true,
  };
}

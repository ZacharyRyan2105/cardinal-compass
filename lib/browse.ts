import "server-only";
import departmentsJson from "@/data/departments.json";
import { COURSES } from "./catalog";
import type { Course } from "./types";

/**
 * Data for the Browse courses / Browse professors pages: a department index (A-Z) and, per department,
 * its courses and the professors teaching them. Built once from the catalog and cached in memory.
 */
const NAMES = departmentsJson.departments as Record<string, string>;

/** What a browse row needs (no hours range, anchors, etc.). */
export interface BrowseCourse {
  code: string;
  title: string;
  description: string;
  hrsWeek: number;
  unitsMin: number;
  unitsMax: number;
  terms: string[];
  ways: string[];
  instructors: string[];
  prereqs: string[];
  offeredNote?: string;
}
export interface BrowseProfessor {
  name: string;
  courses: { code: string; title: string }[];
}
export interface Department {
  code: string;
  name: string;
  courses: number;
  professors: number;
}

const toRow = (c: Course): BrowseCourse => ({
  code: c.code,
  title: c.title,
  description: c.description,
  hrsWeek: c.hrsWeek,
  unitsMin: c.unitsMin,
  unitsMax: c.unitsMax,
  terms: c.terms,
  ways: c.ways,
  instructors: c.instructors,
  prereqs: c.prereqs,
  offeredNote: c.offeredNote,
});

const sortTitle = (t: string) => t.replace(/^(\[[^\]]*\]\s*|["'“‘(]+)/, "").toLowerCase();
const lastName = (n: string) => n.trim().split(/\s+/).pop() ?? n;
export const byLastName = (a: string, b: string) => lastName(a).localeCompare(lastName(b)) || a.localeCompare(b);

let cache: { departments: Department[]; bySubject: Map<string, Course[]> } | null = null;
function build() {
  const bySubject = new Map<string, Course[]>();
  for (const c of COURSES) bySubject.set(c.subject, [...(bySubject.get(c.subject) ?? []), c]);
  const departments = [...bySubject.entries()]
    .map(([code, list]) => ({ code, name: NAMES[code] ?? code, courses: list.length, professors: new Set(list.flatMap((c) => c.instructors)).size }))
    .sort((a, b) => a.code.localeCompare(b.code));
  cache = { departments, bySubject };
  return cache;
}

export function departments(): Department[] {
  return (cache ?? build()).departments;
}

/** A department's courses (A-Z by title) and its professors (A-Z by last name), or null for an unknown code. */
export function department(code: string): { department: Department; courses: BrowseCourse[]; professors: BrowseProfessor[] } | null {
  const c = cache ?? build();
  const list = c.bySubject.get(code);
  const dept = c.departments.find((d) => d.code === code);
  if (!list || !dept) return null;
  const profs = new Map<string, BrowseProfessor>();
  for (const course of list)
    for (const name of course.instructors) {
      const p = profs.get(name) ?? { name, courses: [] };
      p.courses.push({ code: course.code, title: course.title });
      profs.set(name, p);
    }
  return {
    department: dept,
    // A-Z by title, ignoring leading tags like "[FIN I]" or quotes
    courses: list.map(toRow).sort((a, b) => sortTitle(a.title).localeCompare(sortTitle(b.title))),
    professors: [...profs.values()].sort((a, b) => byLastName(a.name, b.name)),
  };
}

export const browseRow = toRow;

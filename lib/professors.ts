import { COURSES } from "./catalog";

export interface ProfessorInfo {
  name: string;
  courses: { code: string; title: string; hrsWeek: number; difficulty: number; terms: string[] }[];
}

let index: Map<string, ProfessorInfo> | null = null;
function build() {
  index = new Map();
  for (const c of COURSES) {
    for (const name of c.instructors) {
      const p = index.get(name) ?? { name, courses: [] };
      p.courses.push({ code: c.code, title: c.title, hrsWeek: c.hrsWeek, difficulty: c.difficulty, terms: c.terms });
      index.set(name, p);
    }
  }
  return index;
}

export function getProfessor(name: string): ProfessorInfo | undefined {
  return (index ?? build()).get(name);
}

/**
 * Search by professor name, or by course code: a department ("ECON", "MS&E"), a partial code ("ECON 5", "cs10"),
 * or a full code ("CS 106A"). Spaces and case don't matter. Code matches list only the matching courses, and
 * professors teaching more matching courses (an exact code first) come first.
 */
export function searchProfessors(q: string, limit = 12): ProfessorInfo[] {
  const query = q.trim().toLowerCase();
  if (!query) return [];
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  const nq = norm(query);
  const hasDigit = /\d/.test(nq);
  const codeHit = (code: string) => (hasDigit ? norm(code).startsWith(nq) : code.slice(0, code.lastIndexOf(" ")).toLowerCase() === nq);
  const scored: { p: ProfessorInfo; score: number }[] = [];
  for (const p of (index ?? build()).values()) {
    const nameHit = p.name.toLowerCase().includes(query);
    const courses = p.courses.filter((c) => codeHit(c.code));
    if (!nameHit && !courses.length) continue;
    const exact = courses.some((c) => norm(c.code) === nq);
    scored.push({ p: nameHit ? p : { ...p, courses }, score: (nameHit ? 1000 : 0) + (exact ? 500 : 0) + courses.length * 10 + p.courses.length / 100 });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.p);
}

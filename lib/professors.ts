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

export function searchProfessors(q: string, limit = 12): ProfessorInfo[] {
  const query = q.trim().toLowerCase();
  if (!query) return [];
  const all = [...(index ?? build()).values()];
  return all
    .filter((p) => p.name.toLowerCase().includes(query) || p.courses.some((c) => c.code.toLowerCase().replace(" ", "") === query.replace(/\s/g, "")))
    .sort((a, b) => b.courses.length - a.courses.length)
    .slice(0, limit);
}

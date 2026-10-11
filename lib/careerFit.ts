import { CAREERS, COURSES, CIP, MAJOR_MAP, getCourse, type Career } from "./catalog";
import type { PlanItem, Profile } from "./types";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9+]/g, "");
/** Skill match on normalized phrases: "SQL/Databases" ~ "SQL", "Deep learning" ~ "Deep learning (PyTorch)". */
export function skillMatches(courseSkill: string, target: string): boolean {
  const a = norm(courseSkill);
  const b = norm(target);
  return a === b || (b.length >= 3 && a.includes(b)) || (a.length >= 3 && b.includes(a));
}

export interface SkillCoverage {
  skill: string;
  courses: { code: string; title: string; status: PlanItem["status"]; year: number }[];
  suggestions: { code: string; title: string; hrsWeek: number }[];
}

export function careerFit(career: Career, items: PlanItem[]) {
  const inPlan = new Set(items.map((i) => i.courseCode));
  const skills: SkillCoverage[] = career.skills.map((skill) => {
    const courses = items
      .map((i) => ({ i, c: getCourse(i.courseCode) }))
      .filter(({ c }) => c?.skills.some((s) => skillMatches(s, skill)))
      .map(({ i, c }) => ({ code: i.courseCode, title: c!.title, status: i.status, year: i.year }));
    const suggestions = courses.length
      ? []
      : COURSES.filter((c) => !inPlan.has(c.code) && c.terms.length && (parseInt(c.number) || 0) < 250 && c.skills.some((s) => skillMatches(s, skill)))
          .sort((a, b) => Number(career.courses.includes(b.code)) - Number(career.courses.includes(a.code)) || a.difficulty - b.difficulty)
          .slice(0, 3)
          .map((c) => ({ code: c.code, title: c.title, hrsWeek: c.hrsWeek }));
    return { skill, courses, suggestions };
  });
  const covered = skills.filter((s) => s.courses.length).length;
  return { career, skills, coverage: covered / skills.length };
}

export function careerPageData(profile: Profile, items: PlanItem[]) {
  const career = CAREERS.find((c) => c.id === profile.career);
  const others = CAREERS.filter((c) => c.majors.includes(profile.major) && c.id !== profile.career)
    .map((c) => ({ id: c.id, title: c.title, industry: c.industry, coverage: careerFit(c, items).coverage }))
    .sort((a, b) => b.coverage - a.coverage);
  return {
    major: MAJOR_MAP.get(profile.major),
    cip: CIP[profile.major],
    fit: career ? careerFit(career, items) : null,
    keyCourses: (career?.courses ?? []).map((code) => {
      const item = items.find((i) => i.courseCode === code);
      return { code, title: getCourse(code)?.title ?? code, item: item ? { year: item.year, quarter: item.quarter, status: item.status } : null };
    }),
    others,
  };
}

import { CAREERS, COURSES, CIP, MAJOR_MAP, getCourse, type Career } from "./catalog";
import type { PlanItem, Profile } from "./types";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9+]/g, "");
/** Course skill tags that count as an exact match for a career skill when suggesting courses. */
const SUGGEST_SYNONYMS: Record<string, string[]> = {
  communication: ["publicspeaking", "professionalcommunication", "businesscommunication"],
};
const exactSkill = (courseSkill: string, target: string) => norm(courseSkill) === norm(target) || (SUGGEST_SYNONYMS[norm(target)] ?? []).includes(norm(courseSkill));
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

export function careerFit(career: Career, items: PlanItem[], majorId = "") {
  const inPlan = new Set(items.map((i) => i.courseCode));
  const majorSubjects = new Set(
    (MAJOR_MAP.get(majorId)?.requirements ?? []).flatMap((r) => [...(r.subjects ?? []), ...(r.options ?? []).map((o) => o.slice(0, o.lastIndexOf(" ")))]),
  );
  const skills: SkillCoverage[] = career.skills.map((skill) => {
    const courses = items
      .map((i) => ({ i, c: getCourse(i.courseCode) }))
      .filter(({ c }) => c?.skills.some((s) => skillMatches(s, skill)))
      .map(({ i, c }) => ({ code: i.courseCode, title: c!.title, status: i.status, year: i.year }));
    const suggestions = courses.length
      ? []
      : // suggestions need an exact skill match (not "Science communication" for "Communication"), a real course
        // (3+ units, schedulable this year), and favor the career's own courses, then the student's departments
        COURSES.filter(
          (c) =>
            !inPlan.has(c.code) &&
            c.terms.length &&
            !c.offeredNote &&
            c.unitsMax >= 3 &&
            (parseInt(c.number) || 0) < 200 &&
            c.skills.some((s) => exactSkill(s, skill)),
        )
          .sort(
            (a, b) =>
              Number(career.courses.includes(b.code)) - Number(career.courses.includes(a.code)) ||
              Number(majorSubjects.has(b.subject)) - Number(majorSubjects.has(a.subject)) ||
              a.difficulty - b.difficulty,
          )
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
    .map((c) => ({ id: c.id, title: c.title, industry: c.industry, coverage: careerFit(c, items, profile.major).coverage }))
    .sort((a, b) => b.coverage - a.coverage);
  return {
    major: MAJOR_MAP.get(profile.major),
    cip: CIP[profile.major],
    fit: career ? careerFit(career, items, profile.major) : null,
    keyCourses: (career?.courses ?? []).map((code) => {
      const item = items.find((i) => i.courseCode === code);
      return { code, title: getCourse(code)?.title ?? code, item: item ? { year: item.year, quarter: item.quarter, status: item.status } : null };
    }),
    others,
  };
}

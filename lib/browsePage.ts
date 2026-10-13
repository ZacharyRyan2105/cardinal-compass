import "server-only";
import { getCourse } from "./catalog";
import { browseRow, byLastName, departments, type BrowseCourse, type BrowseProfessor } from "./browse";
import { getProfessor } from "./professors";
import { itemStates } from "./progress";
import { QUARTER_NAMES, YEAR_NAMES, type PlanItem, type Profile } from "./types";

/** Shared server data for the Browse courses / Browse professors pages. */
export function browsePageData(profile: Profile, items: PlanItem[]) {
  const states = itemStates(profile, items);
  const planStatus: Record<string, string> = {};
  for (const i of items) {
    const st = states[i.id];
    planStatus[i.courseCode] = st === "completed" ? "Completed" : st === "inProgress" ? "In progress" : `Planned · ${YEAR_NAMES[i.year - 1]} ${QUARTER_NAMES[i.quarter]}`;
  }
  const savedCourses: BrowseCourse[] = profile.priorityCourses.map((code) => getCourse(code)).filter((c) => c !== undefined).map(browseRow);
  const savedProfessors: BrowseProfessor[] = profile.starredProfessors.map((n) => getProfessor(n) ?? { name: n, courses: [] });
  // who teaches the student's upcoming (not completed) classes
  const upcoming = new Map<string, BrowseProfessor>();
  for (const i of items) {
    if (states[i.id] === "completed") continue;
    const c = getCourse(i.courseCode);
    for (const name of c?.instructors ?? []) {
      const p = upcoming.get(name) ?? { name, courses: [] };
      if (!p.courses.some((x) => x.code === i.courseCode)) p.courses.push({ code: i.courseCode, title: c!.title });
      upcoming.set(name, p);
    }
  }
  return {
    departments: departments(),
    savedCourses,
    savedProfessors,
    planStatus,
    upcomingTeachers: [...upcoming.values()].sort((a, b) => byLastName(a.name, b.name)),
  };
}

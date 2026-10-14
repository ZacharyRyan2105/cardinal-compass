/**
 * Quality check for data/careers.json (no AI). Fails if:
 *  - an industry has fewer than 3 careers or a major fewer than 10,
 *  - a career skill matches fewer than 3 catalog courses (so coverage and suggestions can work),
 *  - a signature course is missing, not offered this year, or graduate-level,
 *  - a major id is unknown, an id is duplicated, or a SOC code is malformed.
 *   npm run check:careers
 */
import careersJson from "../data/careers.json";
import { COURSE_MAP, COURSES, MAJORS } from "../lib/catalog";
import { skillMatches } from "../lib/careerFit";

const MIN_PER_INDUSTRY = 3;
const MIN_PER_MAJOR = 10;
const MIN_SKILL_COURSES = 3; // at least a few catalog courses must teach a skill, or it can never be covered or suggested

const { careers, industries } = careersJson as { careers: { id: string; title: string; soc: string; industry: string; majors: string[]; skills: string[]; courses: string[]; timing: string }[]; industries: string[] };
const majorIds = new Set(MAJORS.map((m) => m.id));
const problems: string[] = [];
const skillCount = new Map<string, number>();
const coursesFor = (skill: string) => skillCount.get(skill) ?? skillCount.set(skill, COURSES.filter((c) => !c.offeredNote && c.skills.some((s) => skillMatches(s, skill))).length).get(skill)!;

const ids = new Set<string>();
for (const c of careers) {
  if (ids.has(c.id)) problems.push(`duplicate id ${c.id}`);
  ids.add(c.id);
  if (!/^\d{2}-\d{4}$/.test(c.soc)) problems.push(`${c.id}: SOC code "${c.soc}" should look like 15-1252`);
  if (!industries.includes(c.industry)) problems.push(`${c.id}: unknown industry "${c.industry}"`);
  for (const m of c.majors) if (!majorIds.has(m)) problems.push(`${c.id}: unknown major "${m}"`);
  if (c.skills.length < 4) problems.push(`${c.id}: only ${c.skills.length} skills`);
  for (const s of c.skills) if (coursesFor(s) < MIN_SKILL_COURSES) problems.push(`${c.id}: skill "${s}" matches only ${coursesFor(s)} courses`);
  for (const code of c.courses) {
    const course = COURSE_MAP.get(code);
    if (!course) problems.push(`${c.id}: course ${code} isn't in the catalog`);
    else if (course.offeredNote) problems.push(`${c.id}: course ${code} is view-only (${course.offeredNote})`);
    else if ((parseInt(course.number) || 0) >= 300) problems.push(`${c.id}: course ${code} is graduate-level`);
  }
  if (!c.timing?.trim()) problems.push(`${c.id}: missing timing`);
}

console.log(`${careers.length} careers, ${industries.length} industries\n`);
console.log("Careers per industry:");
for (const ind of industries) {
  const n = careers.filter((c) => c.industry === ind).length;
  console.log(`  ${ind.padEnd(24)} ${n}`);
  if (n < MIN_PER_INDUSTRY) problems.push(`industry "${ind}" has only ${n} careers`);
}
console.log("\nCareers per major:");
for (const m of MAJORS) {
  const n = careers.filter((c) => c.majors.includes(m.id)).length;
  console.log(`  ${m.id.padEnd(8)} ${n}`);
  if (n < MIN_PER_MAJOR) problems.push(`major ${m.id} has only ${n} careers`);
}
if (problems.length) {
  console.log(`\n${problems.length} problem(s):\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log("\nAll checks passed.");

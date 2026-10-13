/**
 * Scrape Stanford ExploreCourses (public XML feed) for every undergraduate-facing department.
 *   npm run scrape            -> writes data/raw-courses.json
 * Then run `npm run enrich` to add hrs/week, difficulty, and skills.
 */
import fs from "node:fs";
import path from "node:path";
import { XMLParser } from "fast-xml-parser";

/**
 * Departments come from ExploreCourses' own department list: every department in the schools undergraduates
 * take courses in, plus allow-listed undergraduate programs elsewhere. Graduate-only schools (most of the
 * GSB, Law, most of Medicine), study-abroad sections and ROTC are skipped.
 */
const SCHOOLS = ["School of Humanities", "School of Engineering", "Doerr School of Sustainability", "School of Education"];
const EXTRA_SUBJECTS = [
  "COLLEGE", "PWR", "ORALCOMM", "ESF", "THINK", "SLE", "ITALIC", // undergraduate education programs
  "ATHLETIC", "KIN", "OUTDOOR", // athletics & kinesiology
  "BUSGEN", // GSB courses open to undergraduates
  "MED", "PEDS", "EPI", "GENE", "SURG", "PATH", // medicine courses common in HumBio / pre-med plans
];
const SKIP_SUBJECTS = new Set(["SCCM", "DESINST", "MLA"]); // graduate programs inside the schools above

const DEPT_NAMES: Record<string, string> = {};

export async function fetchSubjects(): Promise<string[]> {
  const xml = await (await fetch("https://explorecourses.stanford.edu/?view=xml-20200810")).text();
  const out = new Set<string>();
  // department long names for the Browse pages
  for (const d of xml.matchAll(/longname="([^"]+)" name="([^"]+)"/g)) DEPT_NAMES[decode(d[2])] = decode(d[1]);
  for (const m of xml.matchAll(/<school name="([^"]+)">([\s\S]*?)<\/school>/g)) {
    if (!SCHOOLS.some((s) => m[1].startsWith(s))) continue;
    for (const d of m[2].matchAll(/name="([^"]+)"\s*\/>/g)) out.add(decode(d[1]));
  }
  for (const s of EXTRA_SUBJECTS) out.add(s);
  return [...out].filter((s) => !SKIP_SUBJECTS.has(s)).sort();
}

const MAX_NUMBER = 299; // undergrad + early grad courses
const OUT = path.join(process.cwd(), "data", "raw-courses.json");

export const parser = new XMLParser({ ignoreAttributes: true, parseTagValue: false, trimValues: true });

type Q = "Aut" | "Win" | "Spr" | "Sum";
const TERM_MAP: Record<string, Q> = { Autumn: "Aut", Winter: "Win", Spring: "Spr", Summer: "Sum" };

/* eslint-disable @typescript-eslint/no-explicit-any */
export const arr = (x: any) => (x == null || x === "" ? [] : Array.isArray(x) ? x : [x]);

// any department code, e.g. "CS 106B", "MS&E 120", "CHEM 31A"; filtered against known subjects below
const CODE_RE = /\b([A-Z][A-Z&]{1,9})\s?(\d{1,3}[A-Z]{0,3})\b/g;
let KNOWN_SUBJECTS = new Set<string>();

function parsePrereqs(description: string, self: string): { text: string; codes: string[] } {
  const m = description.match(/Prerequisites?:?\s*([^.]*(?:\.[^A-Z][^.]*)*)\.?/i);
  const text = m ? m[1].trim() : "";
  const codes = new Set<string>();
  for (const hit of text.matchAll(CODE_RE)) {
    const subj = hit[1] === "MSE" ? "MS&E" : hit[1];
    if (KNOWN_SUBJECTS.size && !KNOWN_SUBJECTS.has(subj)) continue;
    const code = `${subj} ${hit[2]}`;
    if (code !== self) codes.add(code);
  }
  return { text, codes: [...codes] };
}

export async function fetchSubject(subject: string): Promise<any[]> {
  const enc = encodeURIComponent(subject);
  const all: any[] = [];
  // results are paginated; keep going while pages still contain this department
  for (let page = 0; page < 15; page++) {
    const url = `https://explorecourses.stanford.edu/search?view=xml-20200810&filter-coursestatus-Active=on&page=${page}&catalog=&q=${enc}&filter-departmentcode-${enc}=on`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${subject}: HTTP ${res.status}`);
    const doc = parser.parse(await res.text());
    const batch = arr(doc?.xml?.courses?.course);
    const own = batch.filter((c) => String(c.subject).trim() === subject);
    if (own.length === 0) break; // later pages are keyword matches from other departments
    all.push(...own);
    await new Promise((r) => setTimeout(r, 250));
  }
  return all;
}

/** PWR lists one course per themed section (PWR 1AGA, 1AH, ...); collapse to generic PWR 1 / PWR 2. */
export function collapsePwr(courses: ReturnType<typeof toCourse>[]) {
  const out = courses.filter((c) => c.subject !== "PWR" || !/^[12][A-Z]/.test(c.number));
  for (const level of ["1", "2"]) {
    const sections = courses.filter((c) => c.subject === "PWR" && new RegExp(`^${level}[A-Z]`).test(c.number));
    if (!sections.length) continue;
    const terms = new Set(sections.flatMap((s) => s.terms));
    out.push({
      ...sections[0],
      code: `PWR ${level}`,
      number: level,
      title: level === "1" ? "Writing & Rhetoric 1 (any themed section)" : "Writing & Rhetoric 2 (any themed section)",
      description:
        level === "1"
          ? `Required first-year writing course. Pick from ${sections.length} themed sections (e.g. ${sections.slice(0, 3).map((s) => s.title).join("; ")}). Focus on research-based argument and analysis.`
          : `Second-level writing & oral presentation course, taken sophomore year. ${sections.length} themed sections (e.g. ${sections.slice(0, 3).map((s) => s.title).join("; ")}).`,
      ways: [],
      terms: (["Aut", "Win", "Spr", "Sum"] as Q[]).filter((t) => terms.has(t)),
      instructors: [...new Set(sections.flatMap((s) => s.instructors))].slice(0, 4),
      prereqs: level === "2" ? ["PWR 1"] : [],
      prereqText: level === "2" ? "PWR 1" : "",
    });
  }
  return out;
}

const ENTITIES: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
export const decode = (t: string) =>
  t.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e.toLowerCase()] ?? m),
  );

export function toCourse(c: any) {
  const subject = String(c.subject).trim();
  const number = String(c.code).trim();
  const code = `${subject} ${number}`;
  const numeric = parseInt(number, 10);
  const sections = arr(c.sections?.section);
  const terms = new Set<Q>();
  const instructors = new Set<string>();
  for (const s of sections) {
    const termName = String(s.term ?? "").split(" ").pop() ?? "";
    if (TERM_MAP[termName]) terms.add(TERM_MAP[termName]);
    for (const sch of arr(s.schedules?.schedule)) {
      for (const ins of arr(sch.instructors?.instructor)) {
        if (ins.role === "PI" && ins.firstName && ins.lastName) instructors.add(`${ins.firstName} ${ins.lastName}`);
      }
    }
  }
  const description = decode(String(c.description ?? "")).replace(/\s+/g, " ").trim();
  const { text, codes } = parsePrereqs(description, code);
  const ways = String(c.gers ?? "")
    .split(",")
    .map((g) => g.trim())
    .filter((g) => g.startsWith("WAY-") || g.startsWith("Language") || g.startsWith("College") || g.includes("Writing"));
  return {
    code,
    subject,
    number,
    numeric: isNaN(numeric) ? 999 : numeric,
    title: decode(String(c.title ?? "")).trim(),
    description: description.length > 700 ? description.slice(0, 697) + "..." : description,
    unitsMin: Number(c.unitsMin) || 0,
    unitsMax: Number(c.unitsMax) || 0,
    ways,
    terms: (["Aut", "Win", "Spr", "Sum"] as Q[]).filter((t) => terms.has(t)),
    instructors: [...instructors].slice(0, 4),
    prereqs: codes,
    prereqText: text.slice(0, 300),
    hasSections: sections.length > 0,
  };
}

async function main() {
  const byCode = new Map<string, ReturnType<typeof toCourse>>();
  const SUBJECTS = await fetchSubjects();
  KNOWN_SUBJECTS = new Set(SUBJECTS);
  console.log(`${SUBJECTS.length} departments`);
  for (const subject of SUBJECTS) {
    try {
      const raw = await fetchSubject(subject);
      let kept = 0;
      for (const c of raw) {
        const course = toCourse(c);
        if (course.subject !== subject) continue; // cross-listings are fetched under their own subject
        if (course.numeric > MAX_NUMBER) continue;
        if (!course.hasSections || course.terms.length === 0) continue; // not offered this year
        if (course.unitsMax === 0) continue;
        if (/^(Independent|Directed|Honors Thesis|Research|Special Studies|Teaching)/i.test(course.title)) continue;
        byCode.set(course.code, course);
        kept++;
      }
      console.log(`${subject.padEnd(9)} ${String(raw.length).padStart(4)} listed, ${kept} kept`);
    } catch (e) {
      console.error(`${subject}: failed`, e);
    }
    await new Promise((r) => setTimeout(r, 400)); // be polite to the server
  }
  // courses added on request (npm run add-courses) survive re-scrapes even if filters would drop them
  const additionsFile = path.join(process.cwd(), "data", "catalog-additions.json");
  if (fs.existsSync(additionsFile)) {
    const { fetchCourseByCode, markAlternative } = await import("./add-courses");
    const file = JSON.parse(fs.readFileSync(additionsFile, "utf8"));
    for (const [list, alt] of [[file.codes ?? [], false], [file.alternatives ?? [], true]] as [string[], boolean][]) {
      for (const code of list) {
        if (byCode.has(code)) continue;
        const c = await fetchCourseByCode(code);
        if (c) byCode.set(c.code, alt ? markAlternative(c) : c);
      }
    }
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const courses = collapsePwr([...byCode.values()]).map(({ hasSections, numeric, ...rest }) => rest);
  fs.writeFileSync(OUT, JSON.stringify(courses, null, 1));
  const subjects = [...new Set(courses.map((c) => c.subject))].sort();
  fs.writeFileSync(
    path.join(process.cwd(), "data", "departments.json"),
    JSON.stringify({ _about: "Department names from ExploreCourses (written by npm run scrape).", departments: Object.fromEntries(subjects.map((s) => [s, DEPT_NAMES[s] ?? s])) }, null, 1),
  );
  console.log(`\nWrote ${courses.length} courses -> ${OUT}`);
}

// run only when executed directly (add-courses.ts imports the helpers above)
if (process.argv[1]?.includes("scrape-explorecourses")) main();

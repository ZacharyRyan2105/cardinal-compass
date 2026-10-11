/**
 * Scrape Stanford ExploreCourses (public XML feed) for the departments the planner needs.
 *   npm run scrape            -> writes data/raw-courses.json
 * Then run `npm run enrich` to add hrs/week, difficulty, and skills.
 */
import fs from "node:fs";
import path from "node:path";
import { XMLParser } from "fast-xml-parser";

const SUBJECTS = [
  // modeled majors + their math/science foundations
  "CS", "MS&E", "ECON", "ME", "HUMBIO", "MATH", "STATS", "PHYSICS", "CHEM", "BIO", "ENGR", "CME", "EE",
  // writing, COLLEGE, and departments that carry many WAYS courses
  "PWR", "COLLEGE", "PSYCH", "PHIL", "HISTORY", "POLISCI", "COMM", "ENGLISH", "SOC", "ARTHIST", "MUSIC",
  "CSRE", "EARTHSYS", "LINGUIST", "ANTHRO", "TAPS", "ARTSTUDI", "INTNLREL", "PUBLPOL", "SPANLANG", "CHINLANG", "FRENLANG",
];

const MAX_NUMBER = 299; // undergrad + early grad (coterm-friendly) courses
const OUT = path.join(process.cwd(), "data", "raw-courses.json");

const parser = new XMLParser({ ignoreAttributes: true, parseTagValue: false, trimValues: true });

type Q = "Aut" | "Win" | "Spr" | "Sum";
const TERM_MAP: Record<string, Q> = { Autumn: "Aut", Winter: "Win", Spring: "Spr", Summer: "Sum" };

/* eslint-disable @typescript-eslint/no-explicit-any */
const arr = (x: any) => (x == null || x === "" ? [] : Array.isArray(x) ? x : [x]);

const CODE_RE = /\b(CS|MS&E|MSE|ECON|ME|HUMBIO|MATH|STATS|PHYSICS|CHEM|BIO|ENGR|CME|EE|PWR|PSYCH|PHIL|SOC)\s?(\d{1,3}[A-Z]{0,3})\b/g;

function parsePrereqs(description: string, self: string): { text: string; codes: string[] } {
  const m = description.match(/Prerequisites?:?\s*([^.]*(?:\.[^A-Z][^.]*)*)\.?/i);
  const text = m ? m[1].trim() : "";
  const codes = new Set<string>();
  for (const hit of text.matchAll(CODE_RE)) {
    const subj = hit[1] === "MSE" ? "MS&E" : hit[1];
    const code = `${subj} ${hit[2]}`;
    if (code !== self) codes.add(code);
  }
  return { text, codes: [...codes] };
}

async function fetchSubject(subject: string): Promise<any[]> {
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
function collapsePwr(courses: ReturnType<typeof toCourse>[]) {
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

function toCourse(c: any) {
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
  const description = String(c.description ?? "").replace(/\s+/g, " ").trim();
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
    title: String(c.title ?? "").trim(),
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
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const courses = collapsePwr([...byCode.values()]).map(({ hasSections, numeric, ...rest }) => rest);
  fs.writeFileSync(OUT, JSON.stringify(courses, null, 1));
  console.log(`\nWrote ${courses.length} courses -> ${OUT}`);
}

main();

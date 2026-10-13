/**
 * Add specific courses to the catalog (e.g. ones a student's uploaded plan uses that the
 * department scrape filtered out: grad-level, not offered this year, or unscraped departments).
 *   npm run add-courses -- "MS&E 338" "BUSGEN 101" ...
 * Looks each code up on ExploreCourses (current year, then the previous two years), appends it to
 * data/raw-courses.json, and records it in data/catalog-additions.json so re-scrapes keep it.
 * Then run `npm run enrich` (estimates come from data/ai-estimates.json or the formula).
 *
 *   npm run add-courses -- --alternatives "CS 149" "EE 364A" ...
 * adds courses that only appear as requirement alternatives (not offered this year, or graduate-level):
 * each gets an offeredNote, and the planner/assistant never schedule a course with one on their own.
 */
import fs from "node:fs";
import path from "node:path";
import { arr, parser, toCourse } from "./scrape-explorecourses";

const RAW = path.join(process.cwd(), "data", "raw-courses.json");
const ADDITIONS = path.join(process.cwd(), "data", "catalog-additions.json");
const YEARS = ["", "20252026", "20242025"]; // "" = current catalog year

/** Note for a requirement alternative the planner shouldn't schedule: not offered this year, or graduate-level. */
export function markAlternative<T extends { number: string; terms: string[]; offeredNote?: string }>(c: T): T {
  if (!c.offeredNote && !c.terms.length) c.offeredNote = "Not offered in 2026-27";
  if (!c.offeredNote && (parseInt(c.number, 10) || 0) >= 300) c.offeredNote = "Graduate-level course";
  return c;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function fetchCourseByCode(code: string): Promise<(ReturnType<typeof toCourse> & { offeredNote?: string }) | null> {
  const [subject, number] = [code.slice(0, code.lastIndexOf(" ")), code.slice(code.lastIndexOf(" ") + 1)];
  for (const year of YEARS) {
    const url = `https://explorecourses.stanford.edu/search?view=xml-20200810&page=0&catalog=&q=${encodeURIComponent(`${subject} ${number}`)}${year ? `&academicYear=${year}` : ""}`;
    const res = await fetch(url);
    if (!res.ok) continue;
    const doc = parser.parse(await res.text());
    const hit = arr(doc?.xml?.courses?.course).find((c: any) => String(c.subject).trim() === subject && String(c.code).trim() === number);
    if (!hit) continue;
    const course = toCourse(hit);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { hasSections, numeric, ...rest } = course as any;
    return { ...rest, offeredNote: year ? `Last listed ${year.slice(0, 4)}-${year.slice(6)}` : course.terms.length ? undefined : "Not offered this year" };
  }
  return null;
}

async function main() {
  const alternativesMode = process.argv.includes("--alternatives");
  const codes = process.argv.slice(2).filter((a) => !a.startsWith("--")).map((c) => c.toUpperCase().replace(/\s+/g, " ").trim()).filter(Boolean);
  if (!codes.length) throw new Error('Usage: npm run add-courses -- "SUBJ NUM" ...');
  const raw: any[] = JSON.parse(fs.readFileSync(RAW, "utf8"));
  const have = new Set(raw.map((c) => c.code));
  const file = fs.existsSync(ADDITIONS) ? JSON.parse(fs.readFileSync(ADDITIONS, "utf8")) : {};
  const additions: string[] = file.codes ?? [];
  const alternatives: string[] = file.alternatives ?? [];
  for (const code of codes) {
    if (have.has(code)) {
      console.log(`${code.padEnd(12)} already in catalog`);
      continue;
    }
    const found = await fetchCourseByCode(code);
    const c = found && alternativesMode ? markAlternative(found) : found;
    if (!c) {
      console.log(`${code.padEnd(12)} NOT FOUND on ExploreCourses`);
      continue;
    }
    raw.push(c);
    have.add(code);
    const list = alternativesMode ? alternatives : additions;
    if (!list.includes(code)) list.push(code);
    console.log(`${code.padEnd(12)} added: ${c.title} | ${c.unitsMin}-${c.unitsMax}u | ${c.terms.join("/") || "-"} | ${c.ways.join(",") || "no WAYS"}${c.offeredNote ? ` | ${c.offeredNote}` : ""}`);
    await new Promise((r) => setTimeout(r, 300));
  }
  fs.writeFileSync(RAW, JSON.stringify(raw, null, 1));
  fs.writeFileSync(
    ADDITIONS,
    JSON.stringify(
      {
        _about: "Courses added on request (outside the department scrape's filters). Kept on re-scrape. `alternatives` are requirement options that aren't offered this year or are graduate-level: shown with a note, never auto-scheduled.",
        codes: additions.sort(),
        alternatives: alternatives.sort(),
      },
      null,
      1,
    ),
  );
}

if (process.argv[1]?.includes("add-courses")) main();

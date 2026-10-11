import "server-only";
import { COURSES, getCourse, normalizeCode } from "./catalog";
import { AiLimitError, startAiAction } from "./aiBudget";
import { geminiEnabled, parseJSON } from "./gemini";
import { academicYearStart } from "./planner";
import { UPLOAD_SCHEMA, UPLOAD_SYSTEM } from "./prompts";
import type { Quarter } from "./types";

export interface MappedCourse {
  code: string;
  title: string;
  year: number; // class year 1-5
  quarter: Quarter;
  found: boolean; // exists in current catalog
  confident: boolean;
  source: string; // original row text
}

const SUBJECTS = new Set(COURSES.map((c) => c.subject));
const TERM_WORDS: [RegExp, Quarter][] = [
  [/\b(aut|autumn|fall)\b/i, "Aut"],
  [/\b(win|winter)\b/i, "Win"],
  [/\b(spr|spring)\b/i, "Spr"],
  [/\b(sum|summer)\b/i, "Sum"],
];

/** Regex parser used when Gemini isn't configured (or as a cross-check). */
function heuristicParse(rows: string[][]) {
  const out: { code: string; term: Quarter; academicYear: number; confident: boolean; source: string }[] = [];
  let lastTerm: Quarter | null = null;
  let lastYear: number | null = null;
  for (const row of rows) {
    const text = row.join(" ").replace(/\s+/g, " ").trim();
    if (!text) continue;
    let term: Quarter | null = null;
    for (const [re, q] of TERM_WORDS) if (re.test(text)) term = q;
    const ym = text.match(/\b(20\d\d)(?:\s*[-–/]\s*(?:20)?(\d\d))?\b/);
    let acad: number | null = null;
    if (ym) {
      const y = Number(ym[1]);
      acad = ym[2] ? y : term === "Aut" ? y : term ? y - 1 : y;
    }
    // a row with a term but no course is a term header (Axess style)
    if (term) lastTerm = term;
    if (acad) lastYear = acad;
    for (const m of text.toUpperCase().matchAll(/\b([A-Z&]{2,8})\s?(\d{1,3}[A-Z]{0,4})\b/g)) {
      const subj = m[1] === "MSE" ? "MS&E" : m[1];
      if (!SUBJECTS.has(subj)) continue;
      out.push({
        code: `${subj} ${m[2]}`,
        term: term ?? lastTerm ?? "Aut",
        academicYear: acad ?? lastYear ?? academicYearStart(),
        confident: Boolean((term ?? lastTerm) && (acad ?? lastYear)),
        source: text.slice(0, 120),
      });
      break; // one course per row
    }
  }
  return out;
}

/**
 * Free regex parser first; Gemini is only called (and billed) when the regex result looks
 * unreliable: few courses found, many unknown codes, or terms it had to guess.
 */
function needsAI(found: { code: string; confident: boolean }[], rows: string[][]): boolean {
  const nonEmpty = rows.filter((r) => r.join("").trim()).length;
  if (found.length < 3) return nonEmpty >= 3;
  const unknown = found.filter((f) => !getCourse(f.code)).length;
  const unsure = found.filter((f) => !f.confident).length;
  return unknown / found.length > 0.2 || unsure / found.length > 0.3;
}

export async function mapUploadedRows(rows: string[][], classYear: number, userId: string): Promise<{ courses: MappedCourse[]; usedAI: boolean; aiNote?: string }> {
  const trimmed = rows.slice(0, 250).map((r) => r.map((c) => String(c ?? "").slice(0, 80)));
  let parsed: { code: string; term: Quarter; academicYear: number; confident: boolean; source?: string }[] = heuristicParse(trimmed);
  let usedAI = false;
  let aiNote: string | undefined;
  if (geminiEnabled && needsAI(parsed, trimmed)) {
    let meter: Awaited<ReturnType<typeof startAiAction>> | null = null;
    try {
      meter = await startAiAction(userId, "upload");
      const table = trimmed.filter((r) => r.join("").trim()).map((r, i) => `${i}: ${r.join(" | ")}`).join("\n");
      const res = await meter.generate(
        {
          contents: `Student is currently in class year ${classYear}; the current academic year starts ${academicYearStart()}.\nSpreadsheet rows:\n${table}`,
          config: { systemInstruction: UPLOAD_SYSTEM, responseMimeType: "application/json", responseJsonSchema: UPLOAD_SCHEMA, temperature: 0.1 },
        },
        4000,
      );
      parsed = parseJSON<{ courses: typeof parsed }>(res).courses;
      usedAI = true;
    } catch (e) {
      if (e instanceof AiLimitError) aiNote = e.message;
      else console.error("Gemini upload mapping failed, using regex parser:", e);
    } finally {
      await meter?.commit();
    }
  }

  const entryYear = academicYearStart() - (classYear - 1);
  const seen = new Set<string>();
  const courses: MappedCourse[] = [];
  for (const p of parsed) {
    const code = normalizeCode(p.code);
    if (seen.has(code)) continue;
    seen.add(code);
    const course = getCourse(code);
    courses.push({
      code,
      title: course?.title ?? "(not in current catalog)",
      year: Math.min(5, Math.max(1, p.academicYear - entryYear + 1)),
      quarter: p.term,
      found: Boolean(course),
      confident: p.confident,
      source: p.source ?? "",
    });
  }
  return { courses, usedAI, aiNote };
}

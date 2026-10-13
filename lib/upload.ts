import "server-only";
import { COURSES, getCourse, normalizeCode } from "./catalog";
import { AiLimitError, startAiAction } from "./aiBudget";
import { geminiEnabled, parseJSON } from "./gemini";
import { academicYearStart } from "./planner";
import { UPLOAD_SCHEMA, UPLOAD_SYSTEM } from "./prompts";
import type { Quarter } from "./types";
import { parseGrid } from "./uploadGrid";
import { repeatable } from "./repeatable";

export interface MappedCourse {
  code: string;
  title: string;
  year: number; // class year 1-5
  quarter: Quarter;
  units?: number;
  found: boolean; // exists in the catalog (else it becomes a custom course)
  confident: boolean;
  tentative: boolean;
  source: string; // original cell / row text
}

export interface UploadResult {
  format: "grid" | "list" | "ai";
  courses: MappedCourse[];
  wishlist: { code: string; title: string; found: boolean }[];
  ways: { code: string; way: string; certified: boolean | null }[]; // way = requirement id; certified = catalog agrees (null = custom course)
  ignored: string[];
  repeats: string[];
  usedAI: boolean;
  aiNote?: string;
}

const WAY_IDS: Record<string, string> = { AII: "way-aii", SI: "way-si", SMA: "way-sma", CE: "way-ce", AQR: "way-aqr", FR: "way-fr", ER: "way-er", EDP: "way-edp" };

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

/** Is the free list parser's result too weak to trust (so the AI should read the table)? */
function needsAI(found: { code: string; confident: boolean }[], rows: string[][]): boolean {
  const nonEmpty = rows.filter((r) => r.join("").trim()).length;
  if (found.length < 3) return nonEmpty >= 3;
  const unknown = found.filter((f) => !getCourse(f.code)).length;
  const unsure = found.filter((f) => !f.confident).length;
  return unknown / found.length > 0.2 || unsure / found.length > 0.3;
}

/** Cell-by-cell rendering so the model can see a 2-D layout: "r12c3: ECON 50". */
function cellsText(rows: string[][]): string {
  const out: string[] = [];
  rows.forEach((r, i) => r.forEach((v, j) => v.trim() && out.push(`r${i}c${j}: ${v.trim()}`)));
  return out.join("\n").slice(0, 24000);
}

/**
 * Read an uploaded coursework table:
 *  1. 4-year grid planners: deterministic grid parser (free)
 *  2. transcript / list exports: regex parser (free)
 *  3. anything else (or a weak regex result): the AI reads the table cell by cell
 */
export async function mapUploadedRows(rows: string[][], classYear: number, userId: string): Promise<UploadResult> {
  const trimmed = rows.slice(0, 300).map((r) => r.map((c) => String(c ?? "").slice(0, 120)));
  const entryYear = academicYearStart() - (classYear - 1);
  const toYear = (acad: number) => Math.min(5, Math.max(1, acad - entryYear + 1));
  const title = (code: string) => getCourse(code)?.title ?? "Not in the catalog (added as a custom course)";

  const finish = (format: UploadResult["format"], raw: Omit<MappedCourse, "title" | "found">[], extra: Partial<Omit<UploadResult, "ways">> & { ways?: { code: string; way: string }[] } = {}): UploadResult => {
    const seen = new Set<string>();
    const courses: MappedCourse[] = [];
    for (const r of raw) {
      const code = normalizeCode(r.code);
      // a repeatable course (ATHLETIC 10) is kept once per quarter; anything else once
      const key = repeatable(code) ? `${code}@${r.year}${r.quarter}` : code;
      if (seen.has(key)) continue;
      seen.add(key);
      courses.push({ ...r, code, title: title(code), found: Boolean(getCourse(code)) });
    }
    const wishlist = (extra.wishlist ?? [])
      .map((w) => normalizeCode(w.code))
      .filter((c, i, a) => !courses.some((x) => x.code === c) && a.indexOf(c) === i)
      .map((code) => ({ code, title: title(code), found: Boolean(getCourse(code)) }));
    const tag: Record<string, string> = { "way-aii": "WAY-A-II", "way-si": "WAY-SI", "way-sma": "WAY-SMA", "way-ce": "WAY-CE", "way-aqr": "WAY-AQR", "way-fr": "WAY-FR", "way-er": "WAY-ER", "way-edp": "WAY-EDP" };
    const ways = (extra.ways ?? [])
      .map((w) => ({ code: normalizeCode(w.code), way: w.way }))
      .filter((w) => courses.some((x) => x.code === w.code))
      .map((w) => {
        const c = getCourse(w.code);
        return { ...w, certified: c ? c.ways.includes(tag[w.way]) : null };
      });
    return { format, courses, wishlist, ways, ignored: extra.ignored ?? [], repeats: extra.repeats ?? [], usedAI: format === "ai", aiNote: extra.aiNote };
  };

  // 1) grid planner
  const grid = parseGrid(trimmed);
  if (grid && grid.courses.length >= 3) {
    return finish(
      "grid",
      grid.courses.map((c) => ({ code: c.code, year: c.year, quarter: c.quarter, units: c.units, confident: true, tentative: c.tentative, source: c.cell })),
      { wishlist: grid.wishlist.map((w) => ({ code: w.code, title: "", found: false })), ways: grid.ways, ignored: grid.ignored, repeats: grid.repeats },
    );
  }

  // 2) transcript / list
  const list = heuristicParse(trimmed);
  const listResult = () =>
    list.map((p) => ({ code: p.code, year: toYear(p.academicYear), quarter: p.term, confident: p.confident, tentative: false, source: p.source }));
  if (!geminiEnabled || !needsAI(list, trimmed)) return finish("list", listResult());

  // 3) AI table reader
  let meter: Awaited<ReturnType<typeof startAiAction>> | null = null;
  try {
    meter = await startAiAction(userId, "upload");
    const res = await meter.generate(
      {
        contents: `The student is currently in class year ${classYear}; the current academic year starts ${academicYearStart()}.\nSheet cells:\n${cellsText(trimmed)}`,
        config: { systemInstruction: UPLOAD_SYSTEM, responseMimeType: "application/json", responseJsonSchema: UPLOAD_SCHEMA, temperature: 0.1 },
      },
      6000,
    );
    const ai = parseJSON<{
      courses: { code: string; term: Quarter; classYear: number; academicYear: number; units: number; tentative: boolean }[];
      wishlist: { code: string }[];
      ways: { code: string; way: string }[];
    }>(res);
    return finish(
      "ai",
      ai.courses.map((c) => ({
        code: c.code,
        year: c.classYear >= 1 && c.classYear <= 5 ? c.classYear : c.academicYear > 2000 ? toYear(c.academicYear) : classYear,
        quarter: c.term,
        units: c.units > 0 ? c.units : undefined,
        confident: (c.classYear >= 1 && c.classYear <= 5) || c.academicYear > 2000,
        tentative: Boolean(c.tentative),
        source: "AI table reader",
      })),
      {
        wishlist: (ai.wishlist ?? []).map((w) => ({ code: w.code, title: "", found: false })),
        ways: (ai.ways ?? []).filter((w) => WAY_IDS[w.way]).map((w) => ({ code: w.code, way: WAY_IDS[w.way] })),
      },
    );
  } catch (e) {
    const note = e instanceof AiLimitError ? e.message : undefined;
    if (!note) console.error("AI table reading failed, using the list parser:", e);
    return finish("list", listResult(), { aiNote: note });
  } finally {
    await meter?.commit();
  }
}

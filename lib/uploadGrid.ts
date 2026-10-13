import { repeatable } from "./repeatable";
import type { Quarter } from "./types";

/**
 * Deterministic reader for "4-year grid" planners (e.g. the common Google Sheets
 * "Graduation Plan - 4 Year Course Planner" template):
 *
 *   ,Fall,,Winter,,Spring,,Summer,          <- quarter header row (each quarter = class + units column)
 *   ,Class,Units,Class,Units,...
 *   ,ECON 1,5,PSYCH 1,5,...
 *   Freshman,COLLEGE 101,3,...               <- year label somewhere inside the block
 *   ,Total,18,Total,16,...                   <- ends the year block
 *
 * Also picks up a "Classes to Take" wishlist column and a WAYS mapping table if present.
 * Free and instant; the AI reader (lib/upload.ts) handles layouts this doesn't recognize.
 */

export interface GridCourse {
  code: string;
  year: number; // class year 1-5
  quarter: Quarter;
  units?: number;
  tentative: boolean; // written in parentheses / with a "?" in the sheet
  cell: string; // original text
}
export interface GridResult {
  courses: GridCourse[];
  wishlist: { code: string; units?: number; terms?: string }[];
  ways: { code: string; way: string }[]; // way = requirement id, e.g. "way-aii"
  ignored: string[]; // non-course cells inside the grid (notes, placeholders)
  repeats: string[]; // courses listed more than once (kept once)
}

const QUARTER_WORDS: [RegExp, Quarter][] = [
  [/^(fall|autumn|aut)\b/i, "Aut"],
  [/^(winter|win)\b/i, "Win"],
  [/^(spring|spr)\b/i, "Spr"],
  [/^(summer|sum)\b/i, "Sum"],
];
const YEAR_WORDS: [RegExp, number][] = [
  [/fresh|frosh|first.year|\byear\s*1\b/i, 1],
  [/soph|second.year|\byear\s*2\b/i, 2],
  [/junior|third.year|\byear\s*3\b/i, 3],
  [/senior|fourth.year|\byear\s*4\b/i, 4],
  [/fifth|5th|coterm|\byear\s*5\b/i, 5],
];
const WAYS_CODES: Record<string, string> = {
  AII: "way-aii", "A-II": "way-aii", SI: "way-si", SMA: "way-sma", CE: "way-ce",
  AQR: "way-aqr", FR: "way-fr", ER: "way-er", EDP: "way-edp",
};

// "ECON 1", "CS106B", "PWR2", "MS&E 472", "HISTORY 10N"
const CODE_RE = /\b([A-Z][A-Z&]{1,9})\s?(\d{1,3}[A-Z]{0,4})\b/;

/** Extract a course code (normalized "SUBJ NUM") from a free-text cell, or null. */
export function extractCode(text: string): string | null {
  const m = text.toUpperCase().replace(/MS\s*&\s*E/g, "MS&E").match(CODE_RE);
  if (!m) return null;
  if (["WAYS", "UNITS", "TOTAL", "YEAR", "CLASS"].includes(m[1])) return null;
  return `${m[1] === "MSE" ? "MS&E" : m[1]} ${m[2]}`;
}

function unitsFrom(text: string, unitsCell?: string): number | undefined {
  const fromCell = unitsCell && unitsCell.match(/^\s*(\d{1,2})(?:\s*[/-]\s*\d{1,2})?\s*$/);
  if (fromCell) return Number(fromCell[1]);
  const m = text.match(/(\d{1,2})\s*units?/i);
  return m ? Number(m[1]) : undefined;
}

export function parseGrid(rows: string[][]): GridResult | null {
  const cell = (r: number, c: number) => String(rows[r]?.[c] ?? "").trim();

  // 1) quarter header row: at least 3 quarter words in one row
  let header = -1;
  let qCols: { col: number; q: Quarter }[] = [];
  for (let r = 0; r < rows.length && header < 0; r++) {
    const found: { col: number; q: Quarter }[] = [];
    rows[r].forEach((v, c) => {
      for (const [re, q] of QUARTER_WORDS) if (re.test(String(v).trim()) && String(v).trim().length <= 8) found.push({ col: c, q });
    });
    if (found.length >= 3) {
      header = r;
      qCols = found;
    }
  }
  if (header < 0) return null;
  const firstQ = Math.min(...qCols.map((x) => x.col));
  const lastQ = Math.max(...qCols.map((x) => x.col)) + 1; // + units column

  // 2) year blocks, each ended by a "Total" row
  const blocks: { start: number; end: number; year: number }[] = [];
  let start = header + 1;
  let prevYear = 0;
  for (let r = header + 1; r < rows.length; r++) {
    const isTotal = qCols.some(({ col }) => /^total\b/i.test(cell(r, col))) || /^total\b/i.test(cell(r, 0));
    if (!isTotal) continue;
    let year = 0;
    for (let k = start; k <= r && !year; k++) {
      const label = cell(k, 0) || cell(k, Math.max(0, firstQ - 1));
      for (const [re, y] of YEAR_WORDS) if (re.test(label)) year = y;
    }
    year = year || prevYear + 1;
    if (year > 5) break;
    blocks.push({ start, end: r, year });
    prevYear = year;
    start = r + 1;
  }
  if (!blocks.length) return null;

  // 3) courses inside the blocks
  const courses: GridCourse[] = [];
  const ignored: string[] = [];
  const repeats: string[] = [];
  const seen = new Set<string>();
  for (const b of blocks) {
    for (let r = b.start; r < b.end; r++) {
      for (const { col, q } of qCols) {
        const text = cell(r, col);
        if (!text || /^(class|units?|total)$/i.test(text)) continue;
        const code = extractCode(text);
        if (!code) {
          ignored.push(text);
          continue;
        }
        // a repeatable course (ATHLETIC 10) is kept once per quarter; anything else once
        const key = repeatable(code) ? `${code}@${b.year}${q}` : code;
        if (seen.has(key)) {
          repeats.push(code);
          continue;
        }
        seen.add(key);
        courses.push({
          code,
          year: b.year,
          quarter: q,
          units: unitsFrom(text, cell(r, col + 1)),
          tentative: /^\(.*\)$/.test(text) || /\?/.test(text),
          cell: text,
        });
      }
    }
  }

  // 4) optional "Classes to Take" wishlist: a header cell, then codes below it
  const wishlist: GridResult["wishlist"] = [];
  for (let r = 0; r < rows.length; r++) {
    rows[r].forEach((v, c) => {
      if (!/classes to take|wish ?list|want to take|considering/i.test(String(v))) return;
      for (let k = r + 1, blanks = 0; k < rows.length && blanks < 3; k++) {
        const code = extractCode(cell(k, c));
        if (!code) {
          blanks++;
          continue;
        }
        blanks = 0;
        if (!wishlist.some((w) => w.code === code)) wishlist.push({ code, units: unitsFrom("", cell(k, c + 1)), terms: cell(k, c + 2) || undefined });
      }
    });
  }

  // 5) optional WAYS table: "(AII - 2 courses)" followed by course cells in the same row
  const ways: GridResult["ways"] = [];
  for (let r = 0; r < rows.length; r++) {
    rows[r].forEach((v, c) => {
      const m = String(v).match(/^\(?\s*(A-?II|SI|SMA|CE|AQR|FR|ER|EDP)\b/i);
      if (!m || c < lastQ) return; // the WAYS table sits beside/above the grid
      const way = WAYS_CODES[m[1].toUpperCase()];
      for (let k = c + 1; k < rows[r].length; k++) {
        const code = extractCode(cell(r, k));
        if (code) ways.push({ code, way });
      }
    });
  }

  return { courses, wishlist, ways, ignored, repeats };
}

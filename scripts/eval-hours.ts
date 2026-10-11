/**
 * Calibration check for hours/week estimates.
 *   npm run eval:hours                  (formula only, free)
 *   npm run eval:hours -- --use-gemini  (also scores Gemini; 1 small API call)
 * Holds out 10 reference courses, then predicts their hrs/week (a) with the calibrated
 * formula and (b) with Gemini using only the remaining anchors. Reports mean absolute error.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

import fs from "node:fs";
import { formulaHours, REFERENCE, subjectOffsets } from "../lib/hours";
import { geminiEnabled } from "../lib/gemini";
import type { Course } from "../lib/types";

// held-out courses are all OnCourse-verified rows (source: "OnCourse course evaluations")
const HOLDOUT = ["CS 103", "CS 107", "CS 111", "ECON 51", "ECON 102B", "MS&E 121", "ME 103", "ME 104", "HUMBIO 3A", "HUMBIO 4B"];

async function main() {
  const raw: Course[] = JSON.parse(fs.readFileSync("data/raw-courses.json", "utf8"));
  const catalog = new Map(raw.map((c) => [c.code, c]));
  const refs = REFERENCE.filter((r) => HOLDOUT.includes(r.code));

  // offsets learned without the held-out rows
  const kept = REFERENCE.filter((r) => !HOLDOUT.includes(r.code));
  REFERENCE.splice(0, REFERENCE.length, ...kept);
  const offsets = subjectOffsets(catalog);

  const rows: { code: string; actual: number; formula: number; gemini?: number }[] = refs.map((r) => {
    const c = catalog.get(r.code)!;
    return { code: r.code, actual: r.hrsWeek, formula: formulaHours(c, offsets[c.subject] ?? 0).hrsWeek };
  });

  if (geminiEnabled && process.argv.includes("--use-gemini")) {
    const { estimateBatch } = await import("./enrich-courses");
    const { HOURS_METHOD_PROMPT } = await import("../lib/hours");
    const anchors = kept.map((r) => `${r.code} | ${catalog.get(r.code)?.unitsMax}u | ${r.hrsWeek}h | diff ${r.difficulty} | ${catalog.get(r.code)?.title}`).join("\n");
    const system = `You estimate course workload for Stanford courses.\n${HOURS_METHOD_PROMPT}\nREFERENCE ANCHORS:\n${anchors}\nEstimate by analogy to the most similar anchors.`;
    const est = await estimateBatch(system, refs.map((r) => catalog.get(r.code)!), offsets);
    for (const e of est) {
      const row = rows.find((x) => x.code === e.code);
      if (row) row.gemini = e.hrsWeek;
    }
  }

  const mae = (k: "formula" | "gemini") => {
    const v = rows.filter((r) => r[k] != null);
    return v.length ? (v.reduce((a, r) => a + Math.abs(r[k]! - r.actual), 0) / v.length).toFixed(2) : "n/a";
  };
  console.table(rows);
  console.log(`MAE formula: ${mae("formula")} hrs/week   MAE Gemini: ${mae("gemini")} hrs/week`);
}

main();

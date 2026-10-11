/**
 * Upload the enriched catalog (data/courses.json) to the Supabase `courses` table.
 *   npm run seed
 * Requires SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in .env.local and the migration in
 * supabase/migrations/001_init.sql applied. The app reads the catalog from the bundled JSON
 * for speed; the table mirrors it so you can query/analyze it in Supabase.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Course } from "../lib/types";

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local");
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const courses: Course[] = JSON.parse(fs.readFileSync("data/courses.json", "utf8"));
  const rows = courses.map((c) => ({
    code: c.code, subject: c.subject, number: c.number, title: c.title, description: c.description,
    units_min: c.unitsMin, units_max: c.unitsMax, ways: c.ways, terms: c.terms, instructors: c.instructors,
    prereqs: c.prereqs, prereq_text: c.prereqText, hrs_week: c.hrsWeek, hrs_low: c.hrsLow ?? null,
    hrs_high: c.hrsHigh ?? null, difficulty: c.difficulty, skills: c.skills, hours_source: c.hoursSource,
    anchors: c.anchors ?? [],
  }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await sb.from("courses").upsert(rows.slice(i, i + 500));
    if (error) throw error;
    console.log(`  upserted ${Math.min(i + 500, rows.length)}/${rows.length}`);
  }
  console.log("Done.");
}

main();

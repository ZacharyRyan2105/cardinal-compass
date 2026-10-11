/**
 * Enrich scraped courses with projected hours/week, difficulty (1-5), and key skills.
 *   npm run enrich                 -> reads data/raw-courses.json, writes data/courses.json (no API calls)
 *   npm run enrich -- --use-gemini -> also asks Gemini for courses missing an estimate (costs credits)
 *
 * Priority per course:
 * 1. Reference courses (data/course-hours.json, OnCourse-verified) use their table values directly.
 * 2. data/ai-estimates.json: offline AI estimates prepared once with Claude by analogy to the
 *    reference anchors + the formula prior (committed, so no Gemini credits are spent on this).
 * 3. Optional Gemini estimates (--use-gemini), cached in data/.enrich-cache.json.
 * 4. The calibrated formula in lib/hours.ts.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

import fs from "node:fs";
import path from "node:path";
import { formulaHours, REFERENCE, REFERENCE_BY_CODE, subjectOffsets, HOURS_METHOD_PROMPT } from "../lib/hours";
import { generateJSON, geminiEnabled, GEMINI_MODEL } from "../lib/gemini";
import type { Course } from "../lib/types";

const RAW = path.join(process.cwd(), "data", "raw-courses.json");
const OUT = path.join(process.cwd(), "data", "courses.json");
const CACHE = path.join(process.cwd(), "data", ".enrich-cache.json");
const OFFLINE = path.join(process.cwd(), "data", "ai-estimates.json");
const USE_GEMINI = process.argv.includes("--use-gemini");
const BATCH = 40;
const CONCURRENCY = 4;

type Raw = Omit<Course, "hrsWeek" | "difficulty" | "skills" | "hoursSource">;
interface Estimate {
  code: string;
  hrsWeek: number;
  hrsLow: number;
  hrsHigh: number;
  difficulty: number;
  skills: string[];
  anchors: string[];
}

const SKILL_WORDS: [RegExp, string][] = [
  [/python/i, "Python"], [/c\+\+/i, "C++"], [/\bjava\b/i, "Java"], [/\bsql\b|database/i, "SQL/Databases"],
  [/machine learning/i, "Machine learning"], [/deep learning|neural/i, "Deep learning"], [/statistic/i, "Statistics"],
  [/probabilit/i, "Probability"], [/linear algebra|matri/i, "Linear algebra"], [/optimiz/i, "Optimization"],
  [/econometric|regression/i, "Regression"], [/financ/i, "Finance"], [/accounting/i, "Accounting"],
  [/entrepreneur|startup|venture/i, "Entrepreneurship"], [/design/i, "Design"], [/prototyp/i, "Prototyping"],
  [/cad\b|solidworks/i, "CAD"], [/matlab/i, "MATLAB"], [/circuit/i, "Circuits"], [/thermo/i, "Thermodynamics"],
  [/fluid/i, "Fluid mechanics"], [/writing|essay|rhetoric/i, "Writing"], [/presentation|oral/i, "Public speaking"],
  [/policy/i, "Policy analysis"], [/ethic/i, "Ethics"], [/research/i, "Research methods"], [/data/i, "Data analysis"],
  [/game theory|strategic/i, "Game theory"], [/genetic|genom/i, "Genetics"], [/neuro/i, "Neuroscience"],
  [/public health|health/i, "Public health"], [/psycholog|behavior/i, "Behavioral science"], [/team/i, "Teamwork"],
  [/leadership/i, "Leadership"], [/negotiat/i, "Negotiation"], [/marketing/i, "Marketing"], [/algorithm/i, "Algorithms"],
  [/proof/i, "Proof writing"], [/calculus/i, "Calculus"], [/history|historical/i, "Historical analysis"],
  [/music/i, "Music"], [/spanish/i, "Spanish"], [/chinese|mandarin/i, "Mandarin"], [/french/i, "French"],
];

function keywordSkills(c: Raw): string[] {
  const text = `${c.title} ${c.description}`;
  const out: string[] = [];
  for (const [re, s] of SKILL_WORDS) if (re.test(text) && !out.includes(s)) out.push(s);
  return out.slice(0, 4);
}

function formulaEstimate(c: Raw, offsets: Record<string, number>): Course {
  const f = formulaHours(c, offsets[c.subject] ?? 0);
  const n = parseInt(c.number, 10) || 0;
  const difficulty = Math.min(5, Math.max(1, Math.round(1 + (f.rate - 1.4) * 1.1 + (n >= 100 ? 0.5 : 0))));
  return {
    ...c,
    hrsWeek: f.hrsWeek,
    hrsLow: Math.max(1, Math.round(f.hrsWeek * 0.7)),
    hrsHigh: Math.round(f.hrsWeek * 1.35),
    difficulty,
    skills: keywordSkills(c),
    hoursSource: "formula",
  };
}

const ANCHOR_TABLE = (catalog: Map<string, Raw>) =>
  REFERENCE.map((r) => {
    const c = catalog.get(r.code);
    return `${r.code} | ${c?.unitsMax ?? "?"}u | ${r.hrsWeek}h (${r.hrsLow}-${r.hrsHigh}) | diff ${r.difficulty} | ${c?.title ?? ""}`;
  }).join("\n");

const SYSTEM = (anchors: string) => `You estimate course workload for Stanford undergraduate courses.
${HOURS_METHOD_PROMPT}

REFERENCE ANCHORS (student-reported medians; code | max units | hrs/week (range) | difficulty 1-5 | title):
${anchors}

For each course given, estimate by analogy to the 1-3 most similar anchors (same department, level, format),
using the formula as a prior. Return realistic integers. difficulty: 1 = very easy, 3 = typical, 5 = notoriously hard.
skills: 3-5 short, concrete, employer-recognizable skills the course builds (e.g. "Python", "Regression", "CAD").
anchors: the reference course codes you compared against.`;

const SCHEMA = {
  type: "object",
  properties: {
    estimates: {
      type: "array",
      items: {
        type: "object",
        properties: {
          code: { type: "string" },
          hrsWeek: { type: "integer" },
          hrsLow: { type: "integer" },
          hrsHigh: { type: "integer" },
          difficulty: { type: "integer" },
          skills: { type: "array", items: { type: "string" } },
          anchors: { type: "array", items: { type: "string" } },
        },
        required: ["code", "hrsWeek", "hrsLow", "hrsHigh", "difficulty", "skills", "anchors"],
      },
    },
  },
  required: ["estimates"],
};

export async function estimateBatch(system: string, batch: Raw[], offsets: Record<string, number>): Promise<Estimate[]> {
  const lines = batch
    .map((c) => {
      const f = formulaHours(c, offsets[c.subject] ?? 0);
      return `- ${c.code} | ${c.unitsMin}-${c.unitsMax}u | formula prior ${f.hrsWeek}h | ${c.title} | ${c.description.slice(0, 350)}`;
    })
    .join("\n");
  const res = await generateJSON<{ estimates: Estimate[] }>({
    system,
    prompt: `Estimate these ${batch.length} courses:\n${lines}`,
    schema: SCHEMA,
    temperature: 0.2,
  });
  return res.estimates;
}

async function main() {
  const raw: Raw[] = JSON.parse(fs.readFileSync(RAW, "utf8"));
  const catalog = new Map(raw.map((c) => [c.code, c]));
  const offsets = subjectOffsets(catalog);
  console.log("Subject calibration offsets:", offsets);

  const offline: Record<string, Estimate> = fs.existsSync(OFFLINE) ? JSON.parse(fs.readFileSync(OFFLINE, "utf8")).estimates : {};
  const cache: Record<string, Estimate> = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, "utf8")) : {};
  for (const [code, e] of Object.entries(offline)) cache[code] ??= e;
  const todo = raw.filter((c) => !REFERENCE_BY_CODE.has(c.code) && !cache[c.code]);
  console.log(`Offline AI estimates: ${Object.keys(offline).length}; missing an estimate: ${todo.length}`);

  if (USE_GEMINI && geminiEnabled && todo.length) {
    console.log(`Gemini (${GEMINI_MODEL}): estimating ${todo.length} courses in batches of ${BATCH}...`);
    const system = SYSTEM(ANCHOR_TABLE(catalog));
    const batches: Raw[][] = [];
    for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
    let done = 0;
    const worker = async () => {
      while (batches.length) {
        const b = batches.shift()!;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const est = await estimateBatch(system, b, offsets);
            for (const e of est) if (catalog.has(e.code)) cache[e.code] = e;
            break;
          } catch (e) {
            console.warn(`  batch failed (attempt ${attempt + 1}):`, (e as Error).message);
            await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)));
          }
        }
        done += b.length;
        fs.writeFileSync(CACHE, JSON.stringify(Object.fromEntries(Object.entries(cache).filter(([k]) => !offline[k]))));
        process.stdout.write(`\r  ${done}/${todo.length}`);
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    console.log();
  } else if (todo.length) {
    console.log(`Using the calibrated formula for those ${todo.length} (pass --use-gemini to estimate them with Gemini credits).`);
  }

  const counts = { reference: 0, estimate: 0, formula: 0 };
  const courses: Course[] = raw.map((c) => {
    const ref = REFERENCE_BY_CODE.get(c.code);
    if (ref) {
      counts.reference++;
      return { ...c, hrsWeek: ref.hrsWeek, hrsLow: ref.hrsLow, hrsHigh: ref.hrsHigh, difficulty: ref.difficulty, skills: ref.skills, hoursSource: "reference" };
    }
    const e = cache[c.code];
    if (e && e.hrsWeek > 0 && e.hrsWeek < 60) {
      counts.estimate++;
      return {
        ...c,
        hrsWeek: e.hrsWeek,
        hrsLow: Math.min(e.hrsLow, e.hrsWeek),
        hrsHigh: Math.max(e.hrsHigh, e.hrsWeek),
        difficulty: Math.min(5, Math.max(1, e.difficulty)),
        skills: e.skills.slice(0, 5),
        anchors: e.anchors.filter((a) => REFERENCE_BY_CODE.has(a)).slice(0, 3),
        hoursSource: "estimate",
      };
    }
    counts.formula++;
    return formulaEstimate(c, offsets);
  });

  fs.writeFileSync(OUT, JSON.stringify(courses));
  console.log(`Wrote ${courses.length} courses -> ${OUT}`, counts);
}

if (process.argv[1]?.includes("enrich-courses")) main();

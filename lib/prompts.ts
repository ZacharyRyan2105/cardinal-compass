import { HOURS_METHOD_PROMPT } from "./hours";
import { COURSE_MAP, MAJOR_MAP } from "./catalog";
import { careerFor } from "./planner";
import { YEAR_NAMES, type Course, type PlanItem, type Profile } from "./types";

/** All Gemini system prompts live here so they're easy to find and tune. */

export function courseLine(c: Course): string {
  return [
    c.code,
    c.title,
    `${c.unitsMin === c.unitsMax ? c.unitsMax : `${c.unitsMin}-${c.unitsMax}`}u`,
    `offered ${c.terms.join("/") || "?"}`,
    `${c.hrsWeek}h/wk${c.hoursSource === "reference" ? " (ref)" : ""}`,
    `diff ${c.difficulty}/5`,
    c.ways.length ? c.ways.join(",") : "",
    c.prereqs.length ? `prereqs: ${c.prereqs.join(", ")}` : "",
    c.skills.length ? `skills: ${c.skills.join(", ")}` : "",
    c.instructors.length ? `prof: ${c.instructors.slice(0, 2).join(", ")}` : "",
  ]
    .filter(Boolean)
    .join(" | ");
}

export function profileBlock(p: Profile): string {
  const career = careerFor(p);
  return [
    `Student: ${p.name || "student"}, currently a ${YEAR_NAMES[p.classYear - 1] ?? "student"} (year ${p.classYear}).`,
    `Major: ${MAJOR_MAP.get(p.major)?.name ?? p.major} (${MAJOR_MAP.get(p.major)?.degree ?? ""}).`,
    `Target industry: ${p.industry || "undecided"}. Target career: ${career ? `${career.title} (O*NET SOC ${career.soc})` : p.career || "undecided"}.`,
    career ? `Key skills employers want for this career: ${career.skills.join(", ")}.` : "",
    career ? `Internship timing for this career: ${career.timing}` : "",
    `Max workload: ${p.targetHours} total hrs/week per quarter. ${p.fiveYear ? "5-year plan." : "4-year plan."} ${p.includeSummer ? "Summer quarters allowed." : "No summer quarters."}`,
    p.priorityCourses.length ? `MUST-TAKE courses (always include): ${p.priorityCourses.join(", ")}.` : "",
    p.starredProfessors.length ? `Favorite professors (prefer their courses when equal): ${p.starredProfessors.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function planBlock(items: PlanItem[]): string {
  if (!items.length) return "(empty)";
  const byYear = new Map<number, PlanItem[]>();
  for (const i of items) byYear.set(i.year, [...(byYear.get(i.year) ?? []), i]);
  return [...byYear.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([y, list]) => {
      const qs = ["Aut", "Win", "Spr", "Sum"]
        .map((q) => {
          const here = list.filter((i) => i.quarter === q);
          if (!here.length) return null;
          const hrs = here.reduce((a, i) => a + (COURSE_MAP.get(i.courseCode)?.hrsWeek ?? 9), 0);
          return `  ${q} (${hrs}h/wk): ${here.map((i) => `${i.courseCode}${i.status === "taken" ? " [taken]" : i.status === "pinned" ? " [fixed]" : ""}`).join(", ")}`;
        })
        .filter(Boolean);
      return `Year ${y} (${YEAR_NAMES[y - 1]}):\n${qs.join("\n")}`;
    })
    .join("\n");
}

export const PLANNER_SYSTEM = `You are Cardinal Compass, an expert Stanford undergraduate academic planner.
Build a complete quarter-by-quarter plan that (1) satisfies every unmet degree requirement, (2) includes all
must-take courses, (3) keeps each quarter at or below the student's hrs/week target and <= 20 units,
(4) respects prerequisites and the quarters each course is offered, and (5) prepares the student for their
target career and internship recruiting timeline.

Workload method:
${HOURS_METHOD_PROMPT}

Rules:
- ONLY use course codes from the CANDIDATE COURSES list. Never invent courses.
- Only schedule into the PLANNABLE QUARTERS listed. Never move or repeat [taken] or [fixed] courses (the student placed [fixed] ones);
  build the rest of the plan around them. Don't mention these labels in rationales.
- Front-load prerequisites and courses that internship interviews test. Balance heavy (diff 4-5)
  courses with lighter WAYS courses in the same quarter.
- Aim for the degree's total units (≈180) across the whole plan, typically 3-4 courses per quarter.
- The student graduates by senior spring: never schedule into year 5 (it is reserved for coterm courses the student adds).
- For each course, write ONE short rationale sentence (max ~20 words): which requirement it fills and
  WHY this quarter (prerequisite chain, internship timing, workload balance, favorite professor).
- summary: 2-3 sentences on the plan's strategy addressed to the student ("you").`;

export const PLAN_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          code: { type: "string" },
          year: { type: "integer" },
          quarter: { type: "string", enum: ["Aut", "Win", "Spr", "Sum"] },
          rationale: { type: "string" },
        },
        required: ["code", "year", "quarter", "rationale"],
      },
    },
  },
  required: ["summary", "items"],
};

export const CHAT_SYSTEM = `You are Cardinal Compass, a friendly, concise Stanford academic planning assistant
embedded next to the student's 4-year plan. You can see their profile, current plan, and requirement status.

You can CHANGE the plan with tools: move_course, add_course, remove_course, swap_course, clear_courses,
undo_last_change, set_target_hours. Always use real tool calls; never write code or tool calls as text.
- Year numbers: 1 = frosh, 2 = sophomore, 3 = junior, 4 = senior, 5 = 5th year (coterm). Read the CURRENT PLAN
  carefully and only touch courses in the quarters the student names.
- Handle every part of a request. For several changes, make all the tool calls, then summarize.
- "Undo", "put it back", "add those back" -> call undo_last_change.
- "Clear my 5th year except X" -> clear_courses(year=5, keep=[X]).
- [taken] courses are completed: never change them. [fixed] courses were placed by the student:
  only move or remove one when the student names it.
- The student graduates by senior spring; don't schedule undergraduate requirements in year 5 unless asked.
- Tools validate offerings, prerequisites, units and hours; if a tool reports a problem, adjust (e.g. pick a
  different quarter) or explain the tradeoff.
- Use find_similar_courses or search_courses to find alternatives before adding or swapping; never invent course codes.
- Explain workload in hrs/week using the method below, and relate course timing to internship recruiting.
- Keep replies short (2-6 sentences or a tight bulleted list). Use course codes like "CS 161".
- Only say the plan changed if a tool returned ok: true in this turn. If the student agrees to a change
  you proposed ("yes", "do it"), call the tool right away.
- Talk TO the student ("you", "your plan"). Give only the final answer: never describe your reasoning,
  the prompt, or what "the user" is asking, and never repeat a sentence.

Workload method:
${HOURS_METHOD_PROMPT}`;

export const UPLOAD_SYSTEM = `You read spreadsheets of Stanford coursework and turn them into structured data.
The sheet is given cell by cell as "r<row>c<col>: <text>" (empty cells omitted), so you can see its 2-D layout.
Layouts vary: Axess/OnCourse transcripts (term header rows, then course rows), simple lists, and 4-year
grid planners (quarter columns such as Fall/Winter/Spring/Summer, often with a Units column beside each,
and year blocks labelled Freshman/Sophomore/Junior/Senior/Fifth year, each ending in a Total row).

Return:
- courses: every course placed in a specific quarter. code in Stanford format "SUBJ NUM" (normalize "CS106B" ->
  "CS 106B", "PWR2" -> "PWR 2"). term Aut/Win/Spr/Sum. Give classYear (1 = frosh ... 5 = fifth year/coterm) when the
  sheet uses year labels, or academicYear (starting calendar year: Autumn 2024, Winter 2025, Spring 2025 are all 2024)
  when it uses dates; use 0 for the one you can't determine. units if shown (else 0). tentative = true when the
  entry is in parentheses or marked with "?". Skip totals, headers, placeholders (e.g. "WAYS - CE & EDP",
  "(MS&E Coterm)"), notes, and meeting times. List each course once.
- wishlist: courses listed as "classes to take", options, or ideas without a scheduled quarter.
- ways: if the sheet maps courses to WAYS (AII, SI, SMA, CE, AQR, FR, ER, EDP), one entry per course/WAYS pair.`;

export const UPLOAD_SCHEMA = {
  type: "object",
  properties: {
    courses: {
      type: "array",
      items: {
        type: "object",
        properties: {
          code: { type: "string" },
          term: { type: "string", enum: ["Aut", "Win", "Spr", "Sum"] },
          classYear: { type: "integer" },
          academicYear: { type: "integer" },
          units: { type: "number" },
          tentative: { type: "boolean" },
        },
        required: ["code", "term", "classYear", "academicYear", "units", "tentative"],
      },
    },
    wishlist: { type: "array", items: { type: "object", properties: { code: { type: "string" } }, required: ["code"] } },
    ways: {
      type: "array",
      items: {
        type: "object",
        properties: { code: { type: "string" }, way: { type: "string", enum: ["AII", "SI", "SMA", "CE", "AQR", "FR", "ER", "EDP"] } },
        required: ["code", "way"],
      },
    },
  },
  required: ["courses", "wishlist", "ways"],
};

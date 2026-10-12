import "server-only";
import { COURSE_MAP, COURSES, normalizeCode } from "./catalog";
import { AiLimitError, startAiAction } from "./aiBudget";
import { geminiEnabled, parseJSON } from "./gemini";
import {
  candidatesFor,
  careerFor,
  fallbackDesired,
  placeAll,
  autoSlots,
  slotIndex,
  type Desired,
  withPrereqs,
  type Slot,
} from "./planner";
import { courseLine, PLAN_SCHEMA, PLANNER_SYSTEM, planBlock, profileBlock } from "./prompts";
import { checkRequirements, requirementsSummary } from "./requirements";
import type { Course, PlanItem, Profile, Quarter } from "./types";

/** Candidate pool given to Gemini: everything that could fill a gap or serve the career. */
function candidatePool(profile: Profile, taken: PlanItem[]): Course[] {
  const have = new Set(taken.map((i) => i.courseCode));
  const report = checkRequirements(profile.major, taken, profile.assignments);
  const pool = new Map<string, Course>();
  const add = (c?: Course) => c && !have.has(c.code) && c.terms.length && pool.set(c.code, c);
  profile.priorityCourses.forEach((c) => add(COURSE_MAP.get(c)));
  for (const s of [...report.major, ...report.general]) {
    if (s.satisfied) continue;
    const need = (s.requirement.count ?? 1) - s.matched.length;
    candidatesFor(s.requirement, profile, have, Math.max(6, need * 3)).forEach(add);
  }
  careerFor(profile)?.courses.forEach((c) => add(COURSE_MAP.get(c)));
  if (profile.starredProfessors.length) {
    COURSES.filter((c) => c.instructors.some((i) => profile.starredProfessors.includes(i)) && (parseInt(c.number) || 0) < 200)
      .slice(0, 12)
      .forEach(add);
  }
  // cap the prompt size (cost): priority + requirement options first, then the rest
  return [...pool.values()].slice(0, 120);
}

export interface GeneratedPlan {
  items: PlanItem[];
  summary: string;
  skipped: { code: string; reason: string }[];
  usedAI: boolean;
  aiNote?: string;
}

export async function generatePlan(profile: Profile, existing: PlanItem[]): Promise<GeneratedPlan> {
  // completed courses and the student's own planned courses stay; only suggestions are rebuilt
  const taken = existing.filter((i) => i.status !== "planned");
  const slots = autoSlots(profile, taken); // graduate by senior spring; year 5 is only for courses the student adds
  const opts = { targetHours: profile.targetHours, slots, allowOverHours: true };
  const slotOk = (s: Slot) => slots.some((x) => slotIndex(x) === slotIndex(s));

  let desired: Desired[] = [];
  let summary = "";
  let usedAI = false;

  let aiNote: string | undefined;
  if (geminiEnabled) {
    let meter: Awaited<ReturnType<typeof startAiAction>> | null = null;
    try {
      meter = await startAiAction(profile.userId, "plan");
      const pool = candidatePool(profile, taken);
      const prompt = [
        "STUDENT PROFILE:",
        profileBlock(profile),
        "",
        "ALREADY TAKEN / IN PROGRESS:",
        planBlock(taken),
        "",
        "REQUIREMENT STATUS (from taken courses):",
        requirementsSummary(checkRequirements(profile.major, taken, profile.assignments)),
        "",
        `PLANNABLE QUARTERS: ${slots.map((s) => `Y${s.year} ${s.quarter}`).join(", ")}`,
        "",
        `CANDIDATE COURSES (${pool.length}):`,
        ...pool.map((c) => courseLine(c)),
      ].join("\n");
      const res = await meter.generate(
        { contents: prompt, config: { systemInstruction: PLANNER_SYSTEM, responseMimeType: "application/json", responseJsonSchema: PLAN_SCHEMA, temperature: 0.5 } },
        6000,
      );
      const parsed = parseJSON<{ summary: string; items: { code: string; year: number; quarter: Quarter; rationale: string }[] }>(res);
      summary = parsed.summary;
      desired = parsed.items
        .map((i) => ({ code: normalizeCode(i.code), rationale: i.rationale, preferred: { year: i.year, quarter: i.quarter } }))
        .filter((d) => COURSE_MAP.has(d.code))
        .map((d) => (slotOk(d.preferred) ? d : { ...d, preferred: undefined }))
        // place in Gemini's chronological order so its sequencing wins ties
        .sort((a, b) => (a.preferred ? slotIndex(a.preferred) : 99) - (b.preferred ? slotIndex(b.preferred) : 99));
      usedAI = true;
    } catch (e) {
      if (e instanceof AiLimitError) aiNote = e.message;
      else console.error("Gemini plan generation failed, using fallback:", e);
    } finally {
      await meter?.commit();
    }
  }

  // Gemini sometimes picks a course without its prerequisite (e.g. CS 106B without CS 106A)
  desired = withPrereqs(desired, new Set(taken.map((i) => i.courseCode)));

  // Place Gemini's (or nothing yet) choices, then deterministically fill any requirement gaps.
  let { items, skipped } = placeAll(taken, desired, opts, profile.userId);
  const gapFill = fallbackDesired(profile, items);
  if (gapFill.length) {
    const second = placeAll(items, gapFill, opts, profile.userId);
    items = second.items;
    skipped = [...skipped, ...second.skipped];
  }

  if (!summary) {
    const career = careerFor(profile);
    summary = `This plan covers your remaining major and general-education requirements, keeps each quarter near your ${profile.targetHours}-hour weekly limit, and schedules prerequisite chains early${career ? ` ahead of ${career.title} internship recruiting` : ""}.${aiNote ? ` ${aiNote}` : ""}`;
  }
  return { items, summary, skipped, usedAI, aiNote };
}

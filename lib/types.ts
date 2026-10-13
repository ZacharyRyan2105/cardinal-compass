export type Quarter = "Aut" | "Win" | "Spr" | "Sum";
export const QUARTERS: Quarter[] = ["Aut", "Win", "Spr", "Sum"];
export const QUARTER_NAMES: Record<Quarter, string> = {
  Aut: "Autumn",
  Win: "Winter",
  Spr: "Spring",
  Sum: "Summer",
};
export const YEAR_NAMES = ["Frosh", "Sophomore", "Junior", "Senior", "5th Year"];

export interface Course {
  code: string; // "CS 106B"
  subject: string; // "CS"
  number: string; // "106B"
  title: string;
  description: string;
  unitsMin: number;
  unitsMax: number;
  ways: string[]; // e.g. ["WAY-FR", "WAY-AQR"]
  terms: Quarter[]; // quarters offered
  instructors: string[];
  prereqs: string[]; // parsed course codes
  prereqText: string;
  hrsWeek: number; // projected hours/week (median)
  hrsLow?: number;
  hrsHigh?: number;
  difficulty: number; // 1-5
  skills: string[];
  hoursSource: "reference" | "estimate" | "formula";
  anchors?: string[]; // reference courses Gemini compared against
  offeredNote?: string; // e.g. "Not offered this year" for catalog additions
  custom?: boolean; // not in the Stanford catalog: created from a student's upload
}

export interface Profile {
  userId: string;
  name: string;
  classYear: number; // 1 = frosh ... 4 = senior, 5 = 5th year
  major: string; // major id, e.g. "cs"
  track?: string;
  industry: string;
  career: string;
  targetHours: number; // max total hrs/week per quarter
  fiveYear: boolean;
  includeSummer: boolean;
  /** Saved courses: starred in Browse courses or picked in onboarding. The planner always schedules them. */
  priorityCourses: string[];
  starredProfessors: string[];
  onboarded: boolean;
  planSummary?: string;
  /** Manual requirement assignments chosen on the Requirements page, keyed by course code. */
  assignments?: Record<string, Assignment>;
}

/**
 * A student's manual override for one course. Omitted fields fall back to automatic matching.
 * req: a major / non-WAYS requirement id, "elective" (counts toward units only), or "none" (not applied).
 * ways: the WAYS requirement ids the course should count toward (max 2; [] = none).
 */
export interface Assignment {
  req?: string;
  ways?: string[];
}
export const ELECTIVE_BUCKET = "elective";
export const UNAPPLIED_BUCKET = "none";

export interface PlanItem {
  id: string;
  userId: string;
  courseCode: string;
  year: number; // 1-5
  quarter: Quarter;
  /** taken = completed/in progress; pinned = planned by the student (e.g. imported from their sheet), kept on rebuild; planned = AI/scheduler suggestion */
  status: "taken" | "pinned" | "planned";
  rationale?: string;
  units?: number;
}

export interface ChatMessage {
  id: string;
  userId: string;
  role: "user" | "model";
  content: string;
  createdAt: string;
}

export interface Requirement {
  id: string;
  label: string;
  category: string; // "Major core", "WAYS", "Writing", ...
  // satisfied if any `count` of `options` are in plan (or `minUnits` of units across options/prefixes)
  options?: string[];
  subjects?: string[]; // any course in these subjects (e.g. electives) ...
  minNumber?: number; // ... with course number >= minNumber
  maxNumber?: number; // ... and <= maxNumber
  count?: number;
  minUnits?: number;
  ways?: string; // satisfied by courses carrying this WAYS tag
  note?: string;
}

export interface MajorSpec {
  id: string;
  name: string;
  degree: string;
  school: string;
  totalUnits: number;
  description: string;
  requirements: Requirement[];
  sourceUrl: string;
}

export interface RequirementStatus {
  requirement: Requirement;
  satisfied: boolean;
  progress: number; // 0-1
  matched: string[];
  detail: string;
}

export type AiKind = "plan" | "chat" | "upload";
export interface AiUsage {
  id: string;
  userId: string;
  kind: AiKind;
  day: string; // YYYY-MM-DD (UTC)
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

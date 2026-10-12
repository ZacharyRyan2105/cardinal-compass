import "server-only";
import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AiUsage, ChatMessage, PlanItem, Profile, Quarter } from "./types";

/**
 * Data access layer. Uses Supabase when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set;
 * otherwise falls back to a local JSON file (.data/db.json) so the app runs before keys exist.
 * Every function takes the Clerk userId and only touches that user's rows.
 */

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const usingSupabase = Boolean(SUPABASE_URL && SUPABASE_KEY);

let client: SupabaseClient | null = null;
function sb(): SupabaseClient {
  if (!client) client = createClient(SUPABASE_URL!, SUPABASE_KEY!, { auth: { persistSession: false } });
  return client;
}

// ---------- local JSON fallback ----------
interface LocalDB {
  profiles: Record<string, Profile>;
  plan_items: PlanItem[];
  chat_messages: ChatMessage[];
  ai_usage?: AiUsage[];
}
const LOCAL_DIR = process.env.VERCEL ? "/tmp" : path.join(process.cwd(), ".data");
const LOCAL_FILE = path.join(LOCAL_DIR, "db.json");

function readLocal(): LocalDB {
  try {
    return JSON.parse(fs.readFileSync(LOCAL_FILE, "utf8"));
  } catch {
    return { profiles: {}, plan_items: [], chat_messages: [], ai_usage: [] };
  }
}
function writeLocal(db: LocalDB) {
  fs.mkdirSync(LOCAL_DIR, { recursive: true });
  fs.writeFileSync(LOCAL_FILE, JSON.stringify(db, null, 2));
}

// ---------- row mappers ----------
/* eslint-disable @typescript-eslint/no-explicit-any */
const profileFromRow = (r: any): Profile => ({
  userId: r.user_id,
  name: r.name ?? "",
  classYear: r.class_year ?? 1,
  major: r.major ?? "",
  track: r.track ?? undefined,
  industry: r.industry ?? "",
  career: r.career ?? "",
  targetHours: r.target_hours ?? 45,
  fiveYear: !!r.five_year,
  includeSummer: !!r.include_summer,
  priorityCourses: r.priority_courses ?? [],
  starredProfessors: r.starred_professors ?? [],
  onboarded: !!r.onboarded,
  planSummary: r.plan_summary ?? undefined,
  assignments: r.assignments ?? {},
});
const profileToRow = (p: Profile) => ({
  user_id: p.userId,
  name: p.name,
  class_year: p.classYear,
  major: p.major,
  track: p.track ?? null,
  industry: p.industry,
  career: p.career,
  target_hours: p.targetHours,
  five_year: p.fiveYear,
  include_summer: p.includeSummer,
  priority_courses: p.priorityCourses,
  starred_professors: p.starredProfessors,
  onboarded: p.onboarded,
  plan_summary: p.planSummary ?? null,
  assignments: p.assignments ?? {},
  updated_at: new Date().toISOString(),
});
const itemFromRow = (r: any): PlanItem => ({
  id: r.id,
  userId: r.user_id,
  courseCode: r.course_code,
  year: r.year,
  quarter: r.quarter as Quarter,
  status: r.status,
  rationale: r.rationale ?? undefined,
  units: r.units ?? undefined,
});
const itemToRow = (i: PlanItem) => ({
  id: i.id,
  user_id: i.userId,
  course_code: i.courseCode,
  year: i.year,
  quarter: i.quarter,
  status: i.status,
  rationale: i.rationale ?? null,
  units: i.units ?? null,
});
/* eslint-enable @typescript-eslint/no-explicit-any */

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(`Supabase: ${res.error.message}`);
  return res.data;
}

// ---------- profiles ----------
/** False when migration 003 hasn't been applied, so manual requirement assignments can't be saved. */
export async function assignmentsColumnReady(): Promise<boolean> {
  if (!usingSupabase) return true;
  const res = await sb().from("profiles").select("assignments").limit(1);
  return !(res.error && /assignments/.test(res.error.message));
}
export async function getProfile(userId: string): Promise<Profile | null> {
  if (!usingSupabase) return readLocal().profiles[userId] ?? null;
  const data = check(await sb().from("profiles").select("*").eq("user_id", userId).maybeSingle());
  return data ? profileFromRow(data) : null;
}

export async function saveProfile(profile: Profile): Promise<void> {
  if (!usingSupabase) {
    const db = readLocal();
    db.profiles[profile.userId] = profile;
    writeLocal(db);
    return;
  }
  const row = profileToRow(profile);
  const res = await sb().from("profiles").upsert(row);
  if (res.error && /assignments/.test(res.error.message)) {
    // migration 003 not applied yet: save everything except the assignments column
    console.warn("profiles.assignments column missing; run supabase/migrations/003_assignments.sql");
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { assignments, ...rest } = row;
    check(await sb().from("profiles").upsert(rest));
    return;
  }
  check(res);
}

// ---------- plan ----------
export async function getPlan(userId: string): Promise<PlanItem[]> {
  if (!usingSupabase) return readLocal().plan_items.filter((i) => i.userId === userId);
  const data = check(await sb().from("plan_items").select("*").eq("user_id", userId));
  return (data ?? []).map(itemFromRow);
}

/** Replace the user's whole plan (taken + planned) in one go. */
export async function replacePlan(userId: string, items: PlanItem[]): Promise<void> {
  const rows = items.map((i) => ({ ...i, userId }));
  if (!usingSupabase) {
    const db = readLocal();
    db.plan_items = db.plan_items.filter((i) => i.userId !== userId).concat(rows);
    writeLocal(db);
    return;
  }
  check(await sb().from("plan_items").delete().eq("user_id", userId));
  if (rows.length) check(await sb().from("plan_items").insert(rows.map(itemToRow)));
}

// ---------- chat ----------
export async function getMessages(userId: string, limit = 40): Promise<ChatMessage[]> {
  if (!usingSupabase) {
    return readLocal()
      .chat_messages.filter((m) => m.userId === userId && (m.role === "user" || m.role === "model"))
      .slice(-limit);
  }
  const data = check(
    await sb()
      .from("chat_messages")
      .select("*")
      .eq("user_id", userId)
      .in("role", ["user", "model"])
      .order("created_at", { ascending: false })
      .limit(limit),
  );
  return (data ?? [])
    .reverse()
    .map((r) => ({ id: r.id, userId: r.user_id, role: r.role, content: r.content, createdAt: r.created_at }));
}

// ---------- undo snapshots (stored as chat_messages rows with role "snapshot") ----------
export interface PlanSnapshot {
  id: string;
  items: PlanItem[];
  assignments?: Profile["assignments"];
  label: string;
  createdAt: string;
}

export async function saveSnapshot(userId: string, snap: Omit<PlanSnapshot, "id" | "createdAt">): Promise<void> {
  const row = { id: `snap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, role: "snapshot" as const, content: JSON.stringify(snap), createdAt: new Date().toISOString() };
  if (!usingSupabase) {
    const db = readLocal();
    db.chat_messages.push({ ...row, userId } as unknown as ChatMessage);
    writeLocal(db);
    return;
  }
  check(await sb().from("chat_messages").insert({ id: row.id, user_id: userId, role: row.role, content: row.content, created_at: row.createdAt }));
}

/** Most recent snapshot, removed from storage so undo walks back one step at a time. */
export async function popSnapshot(userId: string): Promise<PlanSnapshot | null> {
  if (!usingSupabase) {
    const db = readLocal();
    const all = db.chat_messages.filter((m) => m.userId === userId && (m.role as string) === "snapshot");
    const last = all[all.length - 1];
    if (!last) return null;
    db.chat_messages = db.chat_messages.filter((m) => m.id !== last.id);
    writeLocal(db);
    return { id: last.id, createdAt: last.createdAt, ...JSON.parse(last.content) };
  }
  const data = check(await sb().from("chat_messages").select("*").eq("user_id", userId).eq("role", "snapshot").order("created_at", { ascending: false }).limit(1));
  const r = data?.[0];
  if (!r) return null;
  check(await sb().from("chat_messages").delete().eq("id", r.id));
  return { id: r.id, createdAt: r.created_at, ...JSON.parse(r.content) };
}

export async function hasSnapshot(userId: string): Promise<boolean> {
  if (!usingSupabase) return readLocal().chat_messages.some((m) => m.userId === userId && (m.role as string) === "snapshot");
  const data = check(await sb().from("chat_messages").select("id").eq("user_id", userId).eq("role", "snapshot").limit(1));
  return Boolean(data?.length);
}

export async function addMessages(userId: string, msgs: Omit<ChatMessage, "userId">[]): Promise<void> {
  const rows = msgs.map((m) => ({ ...m, userId }));
  if (!usingSupabase) {
    const db = readLocal();
    db.chat_messages.push(...rows);
    writeLocal(db);
    return;
  }
  check(
    await sb()
      .from("chat_messages")
      .insert(rows.map((m) => ({ id: m.id, user_id: userId, role: m.role, content: m.content, created_at: m.createdAt }))),
  );
}

export async function clearMessages(userId: string): Promise<void> {
  if (!usingSupabase) {
    const db = readLocal();
    db.chat_messages = db.chat_messages.filter((m) => m.userId !== userId);
    writeLocal(db);
    return;
  }
  check(await sb().from("chat_messages").delete().eq("user_id", userId));
}

// ---------- Gemini usage log (budget guardrails) ----------
export async function recordAiUsage(u: AiUsage): Promise<void> {
  if (!usingSupabase) {
    const db = readLocal();
    (db.ai_usage ??= []).push(u);
    writeLocal(db);
    return;
  }
  check(
    await sb().from("ai_usage").insert({
      id: u.id, user_id: u.userId, kind: u.kind, day: u.day,
      input_tokens: u.inputTokens, output_tokens: u.outputTokens, cost_usd: u.costUsd,
    }),
  );
}

/** Usage rows for one day (all users), plus all-time total cost. */
export async function getAiUsage(day: string): Promise<{ today: AiUsage[]; totalCost: number }> {
  if (!usingSupabase) {
    const all = readLocal().ai_usage ?? [];
    return { today: all.filter((u) => u.day === day), totalCost: all.reduce((a, u) => a + u.costUsd, 0) };
  }
  const today = check(await sb().from("ai_usage").select("*").eq("day", day)) ?? [];
  const all = check(await sb().from("ai_usage").select("cost_usd")) ?? [];
  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    today: today.map((r: any) => ({ id: r.id, userId: r.user_id, kind: r.kind, day: r.day, inputTokens: r.input_tokens, outputTokens: r.output_tokens, costUsd: Number(r.cost_usd) })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    totalCost: all.reduce((a: number, r: any) => a + Number(r.cost_usd), 0),
  };
}

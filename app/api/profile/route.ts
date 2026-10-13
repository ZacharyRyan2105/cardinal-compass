import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { getPlan, getProfile, replacePlan, saveProfile } from "@/lib/db";
import { normalizeCode } from "@/lib/catalog";
import { newId } from "@/lib/planner";
import type { PlanItem, Profile } from "@/lib/types";
import { repeatable } from "@/lib/repeatable";

const Row = z.object({ code: z.string(), year: z.number().int().min(1).max(5), quarter: z.enum(["Aut", "Win", "Spr", "Sum"]), units: z.number().min(0).max(20).optional() });

const Body = z.object({
  profile: z.object({
    name: z.string().max(80),
    classYear: z.number().int().min(1).max(5),
    major: z.string(),
    industry: z.string(),
    career: z.string(),
    targetHours: z.number().int().min(20).max(70),
    fiveYear: z.boolean(),
    includeSummer: z.boolean(),
    priorityCourses: z.array(z.string()).max(40), // saved courses (the same list as stars in Browse courses)
    starredProfessors: z.array(z.string()).max(50).optional(),
  }),
  taken: z.array(Row).max(100),
  /** planned courses imported from the student's own sheet: kept when the plan is rebuilt */
  imported: z.array(Row).max(100).optional(),
  /** WAYS choices from the sheet, applied as manual assignments */
  ways: z.array(z.object({ code: z.string(), way: z.string() })).max(40).optional(),
  /** replace previously imported/planned courses instead of merging */
  replace: z.boolean().optional(),
});

export async function GET() {
  const u = await apiUser();
  if ("error" in u) return u.error;
  const [profile, plan] = await Promise.all([getProfile(u.userId), getPlan(u.userId)]);
  return Response.json({ profile, plan });
}

/** Save onboarding answers + taken courses. Planned items are kept (regenerate to rebuild). */
export async function POST(req: Request) {
  const u = await apiUser();
  if ("error" in u) return u.error;
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: parsed.error.message }, { status: 400 });
  const { profile: p, taken, imported = [], ways = [], replace = false } = parsed.data;

  const prev = await getProfile(u.userId);
  const profile: Profile = {
    ...p,
    userId: u.userId,
    priorityCourses: [...new Set(p.priorityCourses.map(normalizeCode))],
    starredProfessors: p.starredProfessors ?? prev?.starredProfessors ?? [],
    onboarded: true,
    planSummary: prev?.planSummary,
    assignments: { ...(prev?.assignments ?? {}) },
  };
  // WAYS choices from the uploaded sheet become manual WAYS assignments (the checker ignores ineligible ones)
  const sheetWays = new Map<string, string[]>();
  for (const w of ways) {
    const code = normalizeCode(w.code);
    sheetWays.set(code, [...new Set([...(sheetWays.get(code) ?? []), w.way])].slice(0, 2));
  }
  for (const [code, list] of sheetWays) profile.assignments![code] = { ...profile.assignments![code], ways: list };
  await saveProfile(profile);

  const existing = await getPlan(u.userId);
  const seen = new Set<string>();
  const codes = new Set<string>();
  const rows = (list: typeof taken, status: PlanItem["status"]) =>
    list.flatMap((t) => {
      const code = normalizeCode(t.code);
      const key = repeatable(code) ? `${code}@${t.year}${t.quarter}` : code; // ATHLETIC 10: once per quarter
      if (seen.has(key)) return [];
      seen.add(key);
      codes.add(code);
      return [{ id: newId(), userId: u.userId, courseCode: code, year: t.year, quarter: t.quarter, status, units: t.units || undefined, rationale: status === "pinned" ? "From your uploaded plan." : undefined } as PlanItem];
    });
  const takenItems = rows(taken, "taken");
  const pinnedItems = rows(imported, "pinned");
  // keep earlier planned / pinned courses unless this save replaces them
  const kept = replace ? [] : existing.filter((i) => i.status !== "taken" && !codes.has(i.courseCode));
  await replacePlan(u.userId, [...takenItems, ...pinnedItems, ...kept]);
  return Response.json({ ok: true });
}

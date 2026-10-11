import { apiUser } from "@/lib/auth";
import { getPlan, getProfile, replacePlan, saveProfile } from "@/lib/db";
import { generatePlan } from "@/lib/planGen";

export const maxDuration = 60; // Gemini plan generation can take ~10-30s

/** (Re)generate the student's plan: keeps taken courses, rebuilds everything planned. */
export async function POST() {
  const u = await apiUser();
  if ("error" in u) return u.error;
  const profile = await getProfile(u.userId);
  if (!profile) return Response.json({ error: "Finish onboarding first" }, { status: 400 });
  const existing = await getPlan(u.userId);
  const result = await generatePlan(profile, existing);
  await replacePlan(u.userId, result.items);
  await saveProfile({ ...profile, planSummary: result.summary });
  return Response.json(result);
}

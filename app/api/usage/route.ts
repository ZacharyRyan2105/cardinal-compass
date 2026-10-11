import { apiUser } from "@/lib/auth";
import { usageSummary } from "@/lib/aiBudget";

/** Today's remaining AI actions for the signed-in user (shown under the chat box). */
export async function GET() {
  const u = await apiUser();
  if ("error" in u) return u.error;
  const s = await usageSummary(u.userId);
  return Response.json({ enabled: s.enabled, remaining: s.remaining, budgetOk: s.budgetOk });
}

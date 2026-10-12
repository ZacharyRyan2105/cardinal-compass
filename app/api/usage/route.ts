import { apiUser } from "@/lib/auth";
import { usageSummary } from "@/lib/aiBudget";

/** Whether the assistant's AI is available (there are no per-user or daily limits; only the all-time budget). */
export async function GET() {
  const u = await apiUser();
  if ("error" in u) return u.error;
  const s = await usageSummary();
  return Response.json({ enabled: s.enabled, budgetOk: s.budgetOk });
}

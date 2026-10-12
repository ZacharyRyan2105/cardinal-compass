import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { assignmentsColumnReady } from "@/lib/db";
import { assignCourse, loadState, resetAssignment, saveState, viewModel } from "@/lib/planTools";

const Body = z.union([
  z.object({ op: z.literal("assign"), code: z.string(), from: z.string(), to: z.string() }),
  z.object({ op: z.literal("reset"), code: z.string().optional() }),
]);

/** Requirements page: move a course between requirement buckets, or reset to automatic. */
export async function POST(req: Request) {
  const u = await apiUser();
  if ("error" in u) return u.error;
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const state = await loadState(u.userId);
  if (!state) return Response.json({ error: "No profile" }, { status: 404 });
  if (!(await assignmentsColumnReady())) {
    return Response.json(
      { error: "Can't save requirement changes yet: the database is missing the assignments column. Run supabase/migrations/003_assignments.sql in the Supabase SQL editor." },
      { status: 503 },
    );
  }
  const b = parsed.data;
  const result = b.op === "assign" ? assignCourse(state, b.code, b.from, b.to) : resetAssignment(state, b.code);
  if (result.ok) await saveState(state, true);
  return Response.json({ result, view: viewModel(state) });
}

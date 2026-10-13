import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { addCourse, loadState, moveCourse, removeCourse, saveState, setTargetHours, swapCourse, viewModel } from "@/lib/planTools";

const Q = z.enum(["Aut", "Win", "Spr", "Sum"]);
const Op = z.discriminatedUnion("op", [
  // itemId picks one instance of a repeatable course (e.g. ATHLETIC 10 in several quarters)
  z.object({ op: z.literal("move"), code: z.string(), itemId: z.string().optional(), year: z.number().int(), quarter: Q }),
  z.object({ op: z.literal("add"), code: z.string(), year: z.number().int().optional(), quarter: Q.optional() }),
  z.object({ op: z.literal("remove"), code: z.string(), itemId: z.string().optional() }),
  z.object({ op: z.literal("swap"), code: z.string(), itemId: z.string().optional(), newCode: z.string() }),
  z.object({ op: z.literal("targetHours"), hours: z.number() }),
]);

export async function GET() {
  const u = await apiUser();
  if ("error" in u) return u.error;
  const state = await loadState(u.userId);
  if (!state) return Response.json({ error: "No profile" }, { status: 404 });
  return Response.json(viewModel(state));
}

/** Manual plan edits from the dashboard (drag & drop, hover-card buttons). */
export async function POST(req: Request) {
  const u = await apiUser();
  if ("error" in u) return u.error;
  const parsed = Op.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const state = await loadState(u.userId);
  if (!state) return Response.json({ error: "No profile" }, { status: 404 });
  const b = parsed.data;
  const result =
    // the student's own edits may override the COLLEGE/PWR timing rule (they get a warning instead)
    b.op === "move" ? moveCourse(state, b.code, { year: b.year, quarter: b.quarter }, "student", b.itemId)
    : b.op === "add" ? addCourse(state, b.code, b.year && b.quarter ? { year: b.year, quarter: b.quarter } : undefined, "Added by you.", "student")
    : b.op === "remove" ? removeCourse(state, b.code, b.itemId)
    : b.op === "swap" ? swapCourse(state, b.code, b.newCode, "Swapped in by you.", "student", b.itemId)
    : setTargetHours(state, b.hours);
  if (result.ok) await saveState(state, b.op === "targetHours");
  return Response.json({ result, view: viewModel(state) });
}

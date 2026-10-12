import { apiUser } from "@/lib/auth";
import { addMessages, hasSnapshot, popSnapshot } from "@/lib/db";
import { newId } from "@/lib/planner";
import { describeDiff, loadState, saveState, viewModel } from "@/lib/planTools";

/** Undo the most recent assistant change (no AI call): restore the snapshot saved before it. */
export async function POST() {
  const u = await apiUser();
  if ("error" in u) return u.error;
  const state = await loadState(u.userId);
  if (!state) return Response.json({ error: "No profile" }, { status: 404 });
  const snap = await popSnapshot(u.userId);
  if (!snap) return Response.json({ error: "There's no earlier change to undo." }, { status: 400 });
  const restored = snap.items.map((i) => ({ ...i, userId: u.userId }));
  const changes = describeDiff(state.items, restored);
  state.items = restored;
  if (snap.assignments !== undefined) state.profile.assignments = snap.assignments;
  await saveState(state, true);
  const reply = `Undid the change from ${snap.label}${changes.length ? `: ${changes.join(", ")}` : ""}. Your plan is back to how it was before.`;
  const now = Date.now();
  await addMessages(u.userId, [
    { id: newId(), role: "user", content: "Undo", createdAt: new Date(now).toISOString() },
    { id: newId(), role: "model", content: reply, createdAt: new Date(now + 1).toISOString() },
  ]);
  return Response.json({ reply, view: viewModel(state), canUndo: await hasSnapshot(u.userId) });
}

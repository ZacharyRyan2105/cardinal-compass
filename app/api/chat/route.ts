import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { runChat } from "@/lib/chat";
import { fixedResponse } from "@/lib/safety";
import { addMessages, clearMessages, getMessages, hasSnapshot, popSnapshot, saveSnapshot } from "@/lib/db";
import { newId } from "@/lib/planner";
import { loadState, saveState, viewModel } from "@/lib/planTools";

export const maxDuration = 60;

const Body = z.object({ message: z.string().min(1).max(2000) });

export async function GET() {
  const u = await apiUser();
  if ("error" in u) return u.error;
  const [messages, canUndo] = await Promise.all([getMessages(u.userId), hasSnapshot(u.userId)]);
  return Response.json({ messages, canUndo });
}

/** One chat turn: Gemini may call plan-editing tools; changes are saved before replying. */
export async function POST(req: Request) {
  const u = await apiUser();
  if ("error" in u) return u.error;
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: "Empty message" }, { status: 400 });
  const state = await loadState(u.userId);
  if (!state) return Response.json({ error: "Finish onboarding first" }, { status: 400 });

  // safety first: a crisis message gets resources immediately, and record edits ("mark X completed") get a
  // fixed answer, both without calling the model
  const crisis = fixedResponse(parsed.data.message);
  if (crisis) {
    const now = Date.now();
    await addMessages(u.userId, [
      { id: newId(), role: "user", content: parsed.data.message, createdAt: new Date(now).toISOString() },
      { id: newId(), role: "model", content: crisis, createdAt: new Date(now + 1).toISOString() },
    ]);
    return Response.json({ reply: crisis, actions: [], view: null, canUndo: await hasSnapshot(u.userId) });
  }

  const history = await getMessages(u.userId, 16);
  // snapshot before this turn so any change can be undone (button or "undo" in chat)
  const before = { items: structuredClone(state.items), assignments: structuredClone(state.profile.assignments ?? {}) };
  try {
    const out = await runChat(state, history, parsed.data.message, { popSnapshot: () => popSnapshot(u.userId) });
    if (out.changed) {
      await saveSnapshot(u.userId, { ...before, label: `"${parsed.data.message.slice(0, 80)}"` });
      await saveState(state, out.profileChanged);
    }
    const now = Date.now();
    await addMessages(u.userId, [
      { id: newId(), role: "user", content: parsed.data.message, createdAt: new Date(now).toISOString() },
      { id: newId(), role: "model", content: out.reply, createdAt: new Date(now + 1).toISOString() },
    ]);
    return Response.json({ reply: out.reply, actions: out.actions, view: out.changed ? viewModel(state) : null, canUndo: out.changed || (await hasSnapshot(u.userId)) });
  } catch (e) {
    console.error("chat failed", e);
    return Response.json({ error: "The AI had trouble responding. Try again in a moment." }, { status: 502 });
  }
}

export async function DELETE() {
  const u = await apiUser();
  if ("error" in u) return u.error;
  await clearMessages(u.userId);
  return Response.json({ ok: true });
}

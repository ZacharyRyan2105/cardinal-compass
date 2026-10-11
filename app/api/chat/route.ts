import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { runChat } from "@/lib/chat";
import { addMessages, clearMessages, getMessages } from "@/lib/db";
import { newId } from "@/lib/planner";
import { loadState, saveState, viewModel } from "@/lib/planTools";

export const maxDuration = 60;

const Body = z.object({ message: z.string().min(1).max(2000) });

export async function GET() {
  const u = await apiUser();
  if ("error" in u) return u.error;
  return Response.json({ messages: await getMessages(u.userId) });
}

/** One chat turn: Gemini may call plan-editing tools; changes are saved before replying. */
export async function POST(req: Request) {
  const u = await apiUser();
  if ("error" in u) return u.error;
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: "Empty message" }, { status: 400 });
  const state = await loadState(u.userId);
  if (!state) return Response.json({ error: "Finish onboarding first" }, { status: 400 });

  const history = await getMessages(u.userId, 16);
  try {
    const out = await runChat(state, history, parsed.data.message);
    if (out.changed) await saveState(state, out.profileChanged);
    const now = Date.now();
    await addMessages(u.userId, [
      { id: newId(), role: "user", content: parsed.data.message, createdAt: new Date(now).toISOString() },
      { id: newId(), role: "model", content: out.reply, createdAt: new Date(now + 1).toISOString() },
    ]);
    return Response.json({ reply: out.reply, actions: out.actions, view: out.changed ? viewModel(state) : null });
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

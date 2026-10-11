"use client";

import { useEffect, useRef, useState } from "react";
import type { ViewModel } from "@/lib/planTools";

interface Msg {
  role: "user" | "model";
  content: string;
  actions?: { tool: string; ok: boolean; message: string }[];
}

const SUGGESTIONS = [
  "Why is CS 161 scheduled when it is?",
  "Make my heaviest quarter lighter",
  "Which classes should I take before internship recruiting?",
  "Swap one of my WAYS courses for something more fun",
];

const TOOL_EMOJI: Record<string, string> = { move_course: "↔️", add_course: "➕", remove_course: "🗑️", swap_course: "🔄", set_target_hours: "⏱️" };

/** Tiny markdown: **bold**, `code`, and "- " bullets. */
function Rich({ text }: { text: string }) {
  const lines = text.split("\n");
  const inline = (s: string, k: number) =>
    s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
      part.startsWith("**") ? <strong key={`${k}-${i}`}>{part.slice(2, -2)}</strong>
      : part.startsWith("`") ? <code key={`${k}-${i}`} className="rounded bg-black/5 px-1">{part.slice(1, -1)}</code>
      : part,
    );
  return (
    <div className="space-y-1">
      {lines.map((l, i) =>
        /^\s*[-*•]\s+/.test(l) ? (
          <div key={i} className="flex gap-1.5 pl-1">
            <span>•</span>
            <span>{inline(l.replace(/^\s*[-*•]\s+/, ""), i)}</span>
          </div>
        ) : l.trim() ? (
          <p key={i}>{inline(l, i)}</p>
        ) : null,
      )}
    </div>
  );
}

export default function ChatPanel({
  register,
  onPlanChanged,
  greeting,
}: {
  register: (fn: (t: string) => void) => void;
  onPlanChanged: (v: ViewModel) => void;
  greeting: string;
}) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const refreshUsage = () =>
    fetch("/api/usage")
      .then((r) => r.json())
      .then((d) => setLeft(d.enabled && d.budgetOk ? d.remaining.chat : 0))
      .catch(() => {});
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    refreshUsage();
    fetch("/api/chat")
      .then((r) => r.json())
      .then((d) => setMsgs((d.messages ?? []).map((m: Msg) => ({ role: m.role, content: m.content }))));
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [msgs, busy]);

  async function send(text: string) {
    const t = text.trim();
    if (!t || busy) return;
    setInput("");
    setMsgs((m) => [...m, { role: "user", content: t }]);
    setBusy(true);
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: t }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setMsgs((m) => [...m, { role: "model", content: data.reply, actions: data.actions }]);
      if (data.view) onPlanChanged(data.view);
    } catch (e) {
      setMsgs((m) => [...m, { role: "model", content: `⚠️ ${(e as Error).message || "Something went wrong."}` }]);
    } finally {
      setBusy(false);
      refreshUsage();
    }
  }

  useEffect(() => {
    register(send);
  });

  async function clear() {
    await fetch("/api/chat", { method: "DELETE" });
    setMsgs([]);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scroller} className="min-h-0 flex-1 space-y-3 overflow-auto p-3">
        {msgs.length === 0 && (
          <div className="rounded-2xl bg-[#faf7ff] p-4 text-sm">
            <div className="text-2xl">🧭</div>
            <p className="mt-1 font-bold">Hey {greeting}! I&apos;m your planning buddy.</p>
            <p className="text-muted">
              Ask me why a class is where it is, or tell me to change things. I can move, add, swap, and remove courses right on your grid.
            </p>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[88%] rounded-3xl px-3.5 py-2 text-sm ${m.role === "user" ? "rounded-br-md bg-accent text-white" : "rounded-bl-md bg-[#f4f0fa]"}`}>
              <Rich text={m.content} />
              {m.actions && m.actions.length > 0 && (
                <div className="mt-2 space-y-1">
                  {m.actions.map((a, j) => (
                    <div key={j} className={`rounded-xl px-2 py-1 text-[11.5px] font-bold ${a.ok ? "bg-[#e5f7ea] text-[#22703c]" : "bg-[#ffe7e5] text-[#a8352a]"}`}>
                      {TOOL_EMOJI[a.tool] ?? "🛠️"} {a.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex">
            <div className="rounded-3xl rounded-bl-md bg-[#f4f0fa] px-4 py-2.5 text-sm font-bold text-muted">
              <span className="animate-pulse">Thinking about your plan… 🧠</span>
            </div>
          </div>
        )}
      </div>

      <div className="border-t-2 border-line p-2">
        {msgs.length < 2 && (
          <div className="mb-2 flex flex-wrap gap-1">
            {SUGGESTIONS.map((s) => (
              <button key={s} onClick={() => send(s)} className="chip border-2 border-line bg-white text-muted hover:border-accent hover:text-accent">
                {s}
              </button>
            ))}
          </div>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <input className="input" placeholder="e.g. move CS 161 to junior fall" value={input} onChange={(e) => setInput(e.target.value)} disabled={busy} />
          <button className="btn btn-primary px-4" disabled={busy || !input.trim()}>
            ➤
          </button>
        </form>
        <div className="mt-1 flex justify-between text-[11px] font-bold text-muted">
          {msgs.length > 0 ? (
            <button onClick={clear} className="hover:text-foreground">
              Clear chat
            </button>
          ) : (
            <span />
          )}
          {left !== null && <span title="Daily limit keeps the shared AI budget alive">✨ {left} AI messages left today</span>}
        </div>
      </div>
    </div>
  );
}

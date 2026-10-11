"use client";

import { useEffect, useRef, useState } from "react";
import type { ViewModel } from "@/lib/planTools";
import { CheckIcon, RefreshIcon, SendIcon, XIcon } from "../Icons";

interface Msg {
  role: "user" | "model";
  content: string;
  actions?: { tool: string; ok: boolean; message: string }[];
}

const SUGGESTIONS = [
  "Make my heaviest quarter lighter",
  "Which courses should I take before internship recruiting?",
  "Swap one of my WAYS courses for a lighter option",
];

/** Tiny markdown: **bold**, `code`, and "- " bullets. */
function Rich({ text }: { text: string }) {
  const lines = text.split("\n");
  const inline = (s: string, k: number) =>
    s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
      part.startsWith("**") ? <strong key={`${k}-${i}`}>{part.slice(2, -2)}</strong>
      : part.startsWith("`") ? <code key={`${k}-${i}`} className="rounded bg-foreground/10 px-1">{part.slice(1, -1)}</code>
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
  initialAsk,
}: {
  register: (fn: (t: string) => void) => void;
  onPlanChanged: (v: ViewModel) => void;
  initialAsk?: string;
}) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const refreshUsage = () =>
    fetch("/api/usage")
      .then((r) => r.json())
      .then((d) => setLeft(!d.enabled ? null : d.budgetOk ? d.remaining.chat : 0))
      .catch(() => {});
  const scroller = useRef<HTMLDivElement>(null);
  const asked = useRef(false);

  useEffect(() => {
    refreshUsage();
    fetch("/api/chat")
      .then((r) => r.json())
      .then((d) => {
        setMsgs((d.messages ?? []).map((m: Msg) => ({ role: m.role, content: m.content })));
        setCanUndo(Boolean(d.canUndo));
        // a question handed over from the Requirements page (?ask=...): send it once, then clean the URL
        if (initialAsk && !asked.current) {
          asked.current = true;
          window.history.replaceState(null, "", "/dashboard");
          sendRef.current?.(initialAsk);
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      setCanUndo(Boolean(data.canUndo));
    } catch (e) {
      setMsgs((m) => [...m, { role: "model", content: (e as Error).message || "Something went wrong. Please try again." }]);
    } finally {
      setBusy(false);
      refreshUsage();
    }
  }

  const sendRef = useRef<((t: string) => void) | null>(null);
  useEffect(() => {
    sendRef.current = send;
    register(send);
  });

  async function undo() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/chat/undo", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setMsgs((m) => [...m, { role: "user", content: "Undo" }, { role: "model", content: data.reply }]);
      onPlanChanged(data.view);
      setCanUndo(Boolean(data.canUndo));
    } catch (e) {
      setMsgs((m) => [...m, { role: "model", content: (e as Error).message }]);
      setCanUndo(false);
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    await fetch("/api/chat", { method: "DELETE" });
    setMsgs([]);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scroller} className="min-h-0 flex-1 space-y-3 overflow-auto p-3">
        {msgs.length === 0 && (
          <div className="rounded-md border border-line bg-surface-2 p-3 text-sm">
            <p className="font-medium">Planning assistant</p>
            <p className="mt-1 text-muted">
              Ask why a course is scheduled where it is, or request a change. The assistant can move, add, swap, and remove courses; every edit is checked against offerings, prerequisites, and your workload limit.
            </p>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[88%] rounded-lg px-3 py-2 text-sm leading-relaxed ${m.role === "user" ? "bg-accent text-accent-fg" : "bg-surface-2"}`}>
              <Rich text={m.content} />
              {m.actions && m.actions.length > 0 && (
                <ul className="mt-2 space-y-1 border-t border-line pt-2">
                  {m.actions.map((a, j) => (
                    <li key={j} className={`flex items-start gap-1.5 text-xs ${a.ok ? "text-ok" : "text-bad"}`}>
                      {a.ok ? <CheckIcon className="mt-0.5 h-3 w-3 shrink-0" /> : <XIcon className="mt-0.5 h-3 w-3 shrink-0" />}
                      <span>{a.message}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex">
            <div className="rounded-lg bg-surface-2 px-3 py-2 text-sm text-muted">
              <span className="animate-pulse">Working…</span>
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-line p-2.5">
        {msgs.length < 2 && (
          <div className="mb-2 flex flex-wrap gap-1">
            {SUGGESTIONS.map((s) => (
              <button key={s} onClick={() => send(s)} className="rounded border border-line px-2 py-1 text-xs text-muted hover:border-accent hover:text-foreground">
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
          <input className="input" placeholder="e.g. Move CS 161 to junior autumn" value={input} onChange={(e) => setInput(e.target.value)} disabled={busy} />
          <button className="btn btn-primary px-3" disabled={busy || !input.trim()} aria-label="Send">
            <SendIcon />
          </button>
        </form>
        <div className="mt-1.5 flex justify-between text-[11px] text-muted">
          <span className="flex gap-3">
            {canUndo && (
              <button onClick={undo} disabled={busy} className="inline-flex items-center gap-1 font-medium text-accent-text hover:underline" title="Restore the plan to before the assistant's last change">
                <RefreshIcon className="h-3 w-3" /> Undo last change
              </button>
            )}
            {msgs.length > 0 && (
              <button onClick={clear} className="hover:text-foreground">
                Clear conversation
              </button>
            )}
          </span>
          {left !== null && <span title="Daily limit keeps the shared AI budget available">{left} messages left today</span>}
        </div>
      </div>
    </div>
  );
}

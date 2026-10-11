"use client";

import { DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { useCallback, useRef, useState } from "react";
import type { ViewModel } from "@/lib/planTools";
import type { Quarter } from "@/lib/types";
import ChatPanel from "./ChatPanel";
import CourseHoverCard from "./CourseHoverCard";
import PlanGrid from "./PlanGrid";
import RequirementsPanel from "./RequirementsPanel";

interface Toast {
  text: string;
  kind: "ok" | "warn" | "error";
}

export default function Dashboard({ initial, greeting, careerTitle }: { initial: ViewModel; greeting: string; careerTitle?: string }) {
  const [vm, setVm] = useState(initial);
  const [tab, setTab] = useState<"chat" | "reqs">("chat");
  const [hover, setHover] = useState<{ code: string; rect: DOMRect; pinned: boolean } | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatSend = useRef<((t: string) => void) | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const flash = useCallback((t: Toast) => {
    setToast(t);
    setTimeout(() => setToast(null), 4500);
  }, []);

  async function op(body: Record<string, unknown>) {
    const res = await fetch("/api/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) return flash({ text: data.error ?? "Something went wrong", kind: "error" });
    setVm(data.view);
    const r = data.result;
    flash({ text: r.ok ? `${r.message}${r.warning ? ` ⚠️ ${r.warning}` : ""}` : r.message, kind: !r.ok ? "error" : r.warning ? "warn" : "ok" });
    return r;
  }

  function onDragEnd(e: DragEndEvent) {
    if (!e.over) return;
    const [year, quarter] = String(e.over.id).split("-");
    const code = String(e.active.id);
    const item = vm.items.find((i) => i.courseCode === code);
    if (!item || (item.year === Number(year) && item.quarter === quarter)) return;
    // optimistic move; server validates and returns the truth
    setVm({ ...vm, items: vm.items.map((i) => (i.courseCode === code ? { ...i, year: Number(year), quarter: quarter as Quarter } : i)) });
    setHover(null);
    op({ op: "move", code, year: Number(year), quarter });
  }

  const cancelLeave = () => leaveTimer.current && clearTimeout(leaveTimer.current);
  const handlers = {
    onHover: (code: string, el: HTMLElement) => {
      cancelLeave();
      if (!hover?.pinned) setHover({ code, rect: el.getBoundingClientRect(), pinned: false });
    },
    onLeave: () => {
      cancelLeave();
      leaveTimer.current = setTimeout(() => setHover((h) => (h?.pinned ? h : null)), 180);
    },
    onClick: (code: string, el: HTMLElement) => setHover({ code, rect: el.getBoundingClientRect(), pinned: true }),
    onAdd: (code: string, year: number, quarter: Quarter) => op({ op: "add", code, year, quarter }),
  };

  async function regenerate() {
    if (!confirm("Rebuild your plan from scratch? Taken courses stay; planned courses are replaced. This uses one of your daily AI plan builds.")) return;
    setRegenerating(true);
    const res = await fetch("/api/plan/generate", { method: "POST" });
    setRegenerating(false);
    if (!res.ok) return flash({ text: "Plan generation failed", kind: "error" });
    const gen = await res.json();
    const view = await (await fetch("/api/plan")).json();
    setVm({ ...view, profile: { ...view.profile, planSummary: gen.summary } });
    flash({ text: gen.usedAI ? "✨ Fresh AI-built plan!" : `Plan rebuilt with the built-in scheduler.${gen.aiNote ? ` ${gen.aiNote}` : ""}`, kind: gen.usedAI ? "ok" : "warn" });
  }

  async function toggleStar(prof: string) {
    const on = !vm.profile.starredProfessors.includes(prof);
    const res = await fetch("/api/professors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: prof, starred: on }) });
    const data = await res.json();
    setVm({ ...vm, profile: { ...vm.profile, starredProfessors: data.starredProfessors } });
    flash({ text: on ? `⭐ Starred ${prof}. The planner will favor their courses.` : `Unstarred ${prof}.`, kind: "ok" });
  }

  const askAI = (prompt: string) => {
    setTab("chat");
    setTimeout(() => chatSend.current?.(prompt), 50);
  };

  const p = vm.profile;
  const quarters: Quarter[] = p.includeSummer ? ["Aut", "Win", "Spr", "Sum"] : ["Aut", "Win", "Spr"];
  const planned = vm.items.filter((i) => i.status === "planned");
  const hoverItem = hover && vm.items.find((i) => i.courseCode === hover.code);
  const hoverCourse = hover && vm.courses[hover.code];
  const heavy = vm.openSlots.filter((s) => vm.items.filter((i) => i.year === s.year && i.quarter === s.quarter).reduce((a, i) => a + (vm.courses[i.courseCode]?.hrsWeek ?? 0), 0) > p.targetHours).length;

  return (
    <div className="mx-auto grid w-full max-w-[1500px] flex-1 gap-4 px-4 py-4 lg:grid-cols-[minmax(0,1fr)_400px]">
      <main className="min-w-0 space-y-4">
        <section className="card flex flex-wrap items-center gap-4 p-5" style={{ background: "linear-gradient(120deg,#fff3e8,#f6efff 55%,#eef4ff)" }}>
          <div className="min-w-[260px] flex-1">
            <h1 className="font-display text-3xl font-semibold">
              Hi {greeting}! 🌲 Here&apos;s your plan ✨
            </h1>
            <p className="mt-1 max-w-3xl text-sm text-foreground/80">{p.planSummary}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Stat emoji="🎯" label="Career" value={careerTitle ?? "—"} />
            <Stat emoji="✅" label="Requirements" value={`${vm.report.satisfiedCount}/${vm.report.totalCount}`} />
            <Stat emoji="🎓" label="Units" value={`${vm.report.units.planned}/${vm.report.units.required}`} />
            <Stat emoji="⏱️" label="Max load" value={`${p.targetHours}h/wk`} />
          </div>
          <div className="flex w-full flex-wrap gap-2">
            <button className="btn btn-primary text-sm" onClick={regenerate} disabled={regenerating}>
              {regenerating ? "🧠 Rebuilding…" : "✨ Rebuild plan"}
            </button>
            <a className="btn btn-ghost text-sm" href="/api/export?format=csv">⬇️ CSV</a>
            <a className="btn btn-ghost text-sm" href="/api/export?format=pdf">⬇️ PDF</a>
            <span className="ml-auto self-center text-xs font-bold text-muted">
              {planned.length} planned · drag cards to move · hover for details
              {heavy > 0 && <span className="ml-2 text-[#c0392b]">🔥 {heavy} quarter{heavy > 1 ? "s" : ""} over target</span>}
            </span>
          </div>
        </section>

        <DndContext id="plan-grid" sensors={sensors} onDragEnd={onDragEnd} onDragStart={() => setHover(null)}>
          <PlanGrid
            items={vm.items}
            courses={vm.courses}
            years={p.fiveYear ? 5 : 4}
            quarters={quarters}
            targetHours={p.targetHours}
            priority={p.priorityCourses}
            openSlots={vm.openSlots}
            handlers={handlers}
          />
        </DndContext>
      </main>

      <aside className="card flex h-[calc(100vh-90px)] flex-col overflow-hidden lg:sticky lg:top-[70px]">
        <div className="flex gap-1 border-b-2 border-line p-2">
          {(["chat", "reqs"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`flex-1 rounded-full py-1.5 text-sm font-extrabold ${tab === t ? "bg-accent text-white" : "text-muted hover:bg-[#f8f4ff]"}`}>
              {t === "chat" ? "💬 Planning chat" : `✅ Requirements (${vm.report.satisfiedCount}/${vm.report.totalCount})`}
            </button>
          ))}
        </div>
        <div className={`min-h-0 flex-1 ${tab === "chat" ? "flex flex-col" : "hidden"}`}>
          <ChatPanel
            register={(fn) => (chatSend.current = fn)}
            onPlanChanged={(view) => setVm(view)}
            greeting={greeting}
          />
        </div>
        {tab === "reqs" && (
          <div className="min-h-0 flex-1 overflow-auto p-3">
            <RequirementsPanel report={vm.report} onAsk={askAI} />
          </div>
        )}
      </aside>

      {hover && hoverItem && hoverCourse && (
        <CourseHoverCard
          key={hover.code}
          course={hoverCourse}
          item={hoverItem}
          rect={hover.rect}
          pinned={hover.pinned}
          starred={p.starredProfessors}
          onEnter={cancelLeave}
          onLeave={handlers.onLeave}
          onClose={() => setHover(null)}
          onRemove={() => {
            setHover(null);
            op({ op: "remove", code: hover.code });
          }}
          onSwap={(newCode) => {
            setHover(null);
            op({ op: "swap", code: hover.code, newCode });
          }}
          onToggleStar={toggleStar}
        />
      )}
      {hover?.pinned && <div className="fixed inset-0 z-40" onClick={() => setHover(null)} />}

      {toast && (
        <div
          className={`fixed bottom-5 left-1/2 z-[60] max-w-xl -translate-x-1/2 rounded-full px-5 py-2.5 text-sm font-bold shadow-lg pop ${toast.kind === "error" ? "bg-[#ffe7e5] text-[#a8352a]" : toast.kind === "warn" ? "bg-[#fff3d6] text-[#8a5c00]" : "bg-[#e5f7ea] text-[#22703c]"}`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

function Stat({ emoji, label, value }: { emoji: string; label: string; value: string }) {
  return (
    <div className="rounded-2xl border-2 border-white/70 bg-white/70 px-3 py-1.5">
      <div className="text-[10px] font-extrabold tracking-wide text-muted">
        {emoji} {label.toUpperCase()}
      </div>
      <div className="text-sm font-black">{value}</div>
    </div>
  );
}

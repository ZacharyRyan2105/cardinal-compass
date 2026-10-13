"use client";

import Link from "next/link";
import { DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import type { ViewModel } from "@/lib/planTools";
import type { Quarter } from "@/lib/types";
import { DownloadIcon, RefreshIcon } from "../Icons";
import { ProgressTracker, StateLegend } from "../Progress";
import ChatPanel from "./ChatPanel";
import CourseHoverCard from "./CourseHoverCard";
import PlanGrid from "./PlanGrid";

interface Toast {
  text: string;
  kind: "ok" | "warn" | "error";
}

export default function Dashboard({ initial, greeting, subtitle, careerTitle, initialAsk }: { initial: ViewModel; greeting: string; subtitle?: string; careerTitle?: string; initialAsk?: string }) {
  const [vm, setVm] = useState(initial);
  const [hover, setHover] = useState<{ code: string; itemId?: string; rect: DOMRect; pinned: boolean } | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  // first-visit tip, remembered per browser (a convenience only, so storage failures just show it again)
  const tipDoneStored = useSyncExternalStore(
    (cb) => {
      window.addEventListener("storage", cb);
      return () => window.removeEventListener("storage", cb);
    },
    () => {
      try {
        return localStorage.getItem("cc-plan-tip") === "done";
      } catch {
        return false;
      }
    },
    () => true, // server render: hide, so the tip never flashes for returning students
  );
  const [tipDismissed, setTipDismissed] = useState(false);
  const showTip = !tipDoneStored && !tipDismissed;
  const dismissTip = () => {
    setTipDismissed(true);
    try {
      localStorage.setItem("cc-plan-tip", "done");
    } catch {}
  };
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
    flash({ text: r.ok ? `${r.message}${r.warning ? ` Note: ${r.warning}` : ""}` : r.message, kind: !r.ok ? "error" : r.warning ? "warn" : "ok" });
    return r;
  }

  function onDragEnd(e: DragEndEvent) {
    if (!e.over) return;
    const [year, quarter] = String(e.over.id).split("-");
    // cards are dragged by plan-item id, so repeated courses (e.g. ATHLETIC 10) move one instance at a time
    const item = vm.items.find((i) => i.id === String(e.active.id));
    if (!item || (item.year === Number(year) && item.quarter === quarter)) return;
    // optimistic move; server validates and returns the truth
    setVm({ ...vm, items: vm.items.map((i) => (i.id === item.id ? { ...i, year: Number(year), quarter: quarter as Quarter } : i)) });
    setHover(null);
    op({ op: "move", code: item.courseCode, itemId: item.id, year: Number(year), quarter });
  }

  const cancelLeave = () => leaveTimer.current && clearTimeout(leaveTimer.current);
  const handlers = {
    onHover: (code: string, el: HTMLElement, itemId?: string) => {
      cancelLeave();
      if (!hover?.pinned) setHover({ code, itemId, rect: el.getBoundingClientRect(), pinned: false });
    },
    onLeave: () => {
      cancelLeave();
      leaveTimer.current = setTimeout(() => setHover((h) => (h?.pinned ? h : null)), 180);
    },
    onClick: (code: string, el: HTMLElement, itemId?: string) => setHover({ code, itemId, rect: el.getBoundingClientRect(), pinned: true }),
    onAdd: (code: string, year: number, quarter: Quarter) => op({ op: "add", code, year, quarter }),
  };

  async function regenerate() {
    if (!confirm("Rebuild your plan? Our suggestions are replaced; your own and completed courses stay.")) return;
    setRegenerating(true);
    const res = await fetch("/api/plan/generate", { method: "POST" });
    setRegenerating(false);
    if (!res.ok) return flash({ text: "Plan generation failed", kind: "error" });
    const gen = await res.json();
    const view = await (await fetch("/api/plan")).json();
    setVm({ ...view, profile: { ...view.profile, planSummary: gen.summary } });
    flash({ text: gen.usedAI ? "Plan rebuilt." : `Plan rebuilt with the built-in scheduler.${gen.aiNote ? ` ${gen.aiNote}` : ""}`, kind: gen.usedAI ? "ok" : "warn" });
  }

  async function toggleStar(prof: string) {
    const on = !vm.profile.starredProfessors.includes(prof);
    const res = await fetch("/api/professors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: prof, starred: on }) });
    const data = await res.json();
    setVm({ ...vm, profile: { ...vm.profile, starredProfessors: data.starredProfessors } });
    flash({ text: on ? `Saved ${prof}. The planner will favor their courses.` : `Removed ${prof} from saved professors.`, kind: "ok" });
  }


  const p = vm.profile;
  const quarters: Quarter[] = p.includeSummer ? ["Aut", "Win", "Spr", "Sum"] : ["Aut", "Win", "Spr"];
  const hoverItem = hover && (vm.items.find((i) => i.id === hover.itemId) ?? vm.items.find((i) => i.courseCode === hover.code));
  const hoverCourse = hover && vm.courses[hover.code];
  const heavySlots = vm.openSlots.filter((s) => vm.items.filter((i) => i.year === s.year && i.quarter === s.quarter).reduce((a, i) => a + (vm.courses[i.courseCode]?.hrsWeek ?? 0), 0) > p.targetHours);
  const heavy = heavySlots.length;

  return (
    <div className="mx-auto grid w-full max-w-[1500px] flex-1 gap-4 px-4 py-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <main className="min-w-0 space-y-3">
        <section className="card p-4">
          <div className="flex flex-wrap items-start gap-4">
            <div className="min-w-[260px] flex-1">
              <h1 className="text-xl font-semibold tracking-tight">Four-Year Plan</h1>
              <p className="text-sm text-muted">{[greeting, subtitle].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary" onClick={regenerate} disabled={regenerating}>
                <RefreshIcon className={`h-3.5 w-3.5 ${regenerating ? "animate-spin" : ""}`} /> {regenerating ? "Rebuilding…" : "Rebuild plan"}
              </button>
              <a className="btn btn-ghost" href="/api/export?format=csv">
                <DownloadIcon className="h-3.5 w-3.5" /> CSV
              </a>
              <a className="btn btn-ghost" href="/api/export?format=pdf">
                <DownloadIcon className="h-3.5 w-3.5" /> PDF
              </a>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <span>
              Career: <span className="font-medium text-foreground">{careerTitle ?? "—"}</span>
            </span>
            <span>
              Weekly limit: <span className="font-medium text-foreground">{p.targetHours} hrs</span>
              {heavy > 0 && (
                <button
                  className="ml-1.5 font-medium text-bad underline-offset-2 hover:underline"
                  title="Show the first quarter over your limit"
                  onClick={() => document.getElementById(`q-${heavySlots[0].year}-${heavySlots[0].quarter}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
                >
                  {heavy} quarter{heavy > 1 ? "s" : ""} over
                </button>
              )}
            </span>
          </div>
          <div className="mt-4">
            <ProgressTracker p={vm.progress} />
          </div>
          {p.planSummary && <p className="mt-3 max-w-4xl text-sm leading-relaxed text-muted">{p.planSummary}</p>}
        </section>

        {showTip && (
          <section className="card border-accent/30 bg-accent-soft p-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="label text-accent-text">How to Use Your Plan</h2>
              <button className="btn btn-ghost btn-sm" onClick={dismissTip}>
                Dismiss
              </button>
            </div>
            <dl className="mt-2 grid gap-1.5 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-3">
              {[
                ["Move", "Drag a class to another quarter."],
                ["Details", "Click a class to see its hours, prerequisites, and why it is planned there."],
                ["Edit", 'Use the assistant. Example: "Make my winter lighter."'],
              ].map(([k, v]) => (
                <div key={k} className="contents">
                  <dt>
                    <span className="inline-block min-w-16 rounded border border-accent/30 bg-surface px-1.5 py-0.5 text-center text-[11px] font-semibold uppercase tracking-wide text-accent-text">{k}</span>
                  </dt>
                  <dd className="text-muted">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <StateLegend suggested />
          <p className="text-xs text-muted">Drag a class to move it. Click a class for details.</p>
        </div>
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
            states={vm.states}
            itemStates={vm.itemStates}
            warnings={vm.timingWarnings}
          />
        </DndContext>
      </main>

      <aside className="card flex h-[calc(100vh-88px)] flex-col overflow-hidden lg:sticky lg:top-[72px]">
        <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
          <span className="text-sm font-medium">Assistant</span>
          <Link href="/requirements" className="text-xs text-muted hover:text-foreground">
            Requirements {vm.report.satisfiedCount}/{vm.report.totalCount}
          </Link>
        </div>
        <ChatPanel register={(fn) => (chatSend.current = fn)} onPlanChanged={(view) => setVm(view)} initialAsk={initialAsk} />
      </aside>

      {hover && hoverItem && hoverCourse && (
        <CourseHoverCard
          key={hover.itemId ?? hover.code}
          course={hoverCourse}
          item={hoverItem}
          state={(hoverItem && vm.itemStates?.[hoverItem.id]) ?? vm.states[hover.code] ?? "planned"}
          rect={hover.rect}
          pinned={hover.pinned}
          starred={p.starredProfessors}
          onEnter={cancelLeave}
          onLeave={handlers.onLeave}
          onClose={() => setHover(null)}
          onRemove={() => {
            setHover(null);
            op({ op: "remove", code: hover.code, itemId: hoverItem.id });
          }}
          onSwap={(newCode) => {
            setHover(null);
            op({ op: "swap", code: hover.code, itemId: hoverItem.id, newCode });
          }}
          onToggleStar={toggleStar}
        />
      )}
      {hover?.pinned && <div className="fixed inset-0 z-40" onClick={() => setHover(null)} />}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 left-1/2 z-[60] max-w-xl -translate-x-1/2 rounded-md border px-4 py-2.5 text-sm shadow-lg fade-in ${toast.kind === "error" ? "border-bad/30 bg-bad-soft text-bad" : toast.kind === "warn" ? "border-warn/30 bg-warn-soft text-warn" : "border-line bg-surface text-foreground"}`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

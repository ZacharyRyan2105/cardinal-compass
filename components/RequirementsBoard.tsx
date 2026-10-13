"use client";

import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import Link from "next/link";
import { useState } from "react";
import { deptVars, subjectOf } from "@/lib/colors";
import type { ViewModel } from "@/lib/planTools";
import { ELECTIVE_BUCKET, UNAPPLIED_BUCKET, type RequirementStatus } from "@/lib/types";
import { CheckIcon, CircleIcon, HalfCircleIcon, RefreshIcon, XIcon } from "./Icons";
import type { CourseState } from "@/lib/progress";
import { ProgressTracker, STATE_CLASS, STATE_LABEL, StateIcon, StateLegend } from "./Progress";
import { titleCase } from "@/lib/text";

interface Toast {
  text: string;
  kind: "ok" | "error";
}

/** Drag courses between requirements, general electives, and "not yet applied". */
export default function RequirementsBoard({ initial }: { initial: ViewModel }) {
  const [vm, setVm] = useState(initial);
  const [drag, setDrag] = useState<{ code: string; from: string } | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const r = vm.report;

  const flash = (t: Toast) => {
    setToast(t);
    setTimeout(() => setToast(null), 4000);
  };

  async function post(body: Record<string, unknown>) {
    const res = await fetch("/api/requirements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) return flash({ text: data.error ?? "Something went wrong", kind: "error" });
    setVm(data.view);
    flash({ text: data.result.message, kind: data.result.ok ? "ok" : "error" });
  }

  function onDragStart(e: DragStartEvent) {
    const [from, code] = String(e.active.id).split("::");
    setDrag({ code, from });
  }
  function onDragEnd(e: DragEndEvent) {
    const d = drag;
    setDrag(null);
    if (!d || !e.over) return;
    const to = String(e.over.id);
    if (to === d.from) return;
    post({ op: "assign", code: d.code, from: d.from, to });
  }

  const canDrop = (bucket: string) => !drag || (bucket !== drag.from && Boolean(r.eligible[drag.code]?.includes(bucket)));
  const isManual = (code: string, bucket: string) => {
    const a = r.manual[code];
    if (!a) return false;
    if (bucket === ELECTIVE_BUCKET) return a.req === ELECTIVE_BUCKET;
    if (bucket === UNAPPLIED_BUCKET) return a.req === UNAPPLIED_BUCKET;
    return a.req === bucket || Boolean(a.ways?.includes(bucket));
  };
  const chip = (code: string, bucket: string) => (
    <Chip
      key={`${bucket}::${code}`}
      code={code}
      bucket={bucket}
      title={vm.courses[code]?.title}
      state={vm.states[code] ?? "planned"}
      manual={isManual(code, bucket)}
      warning={vm.timingWarnings?.[code]}
      onReset={() => post({ op: "reset", code })}
    />
  );

  const groups = new Map<string, RequirementStatus[]>();
  for (const s of [...r.major, ...r.general]) groups.set(s.requirement.category, [...(groups.get(s.requirement.category) ?? []), s]);
  const manualCount = Object.keys(r.manual).length;

  return (
    <DndContext id="requirements-board" sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDrag(null)}>
      <main className="mx-auto w-full max-w-[1400px] space-y-4 px-4 py-6">
        <section className="card flex flex-wrap items-center gap-6 p-5">
          <div className="min-w-[260px] flex-1">
            <h1 className="text-2xl font-semibold tracking-tight">Degree Requirements</h1>
            <p className="mt-1 text-sm text-muted">
              See what each class counts for. Drag a class to count it somewhere else. <span className="text-muted">WAYS are Stanford&apos;s general-education areas; take courses in each.</span>
            </p>
          </div>

          <button className="btn btn-ghost" disabled={manualCount === 0} onClick={() => post({ op: "reset" })} title="Return every class you moved to automatic matching">
            <RefreshIcon className="h-3.5 w-3.5" /> Undo my changes{manualCount ? ` (${manualCount})` : ""}
          </button>
          <div className="w-full">
            <ProgressTracker p={vm.progress} />
          </div>
          <StateLegend />
        </section>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-5">
            {[...groups.entries()].map(([cat, list]) => (
              <section key={cat}>
                <h2 className="label mb-2">{cat}</h2>
                <div className="grid gap-2 md:grid-cols-2">
                  {list.map((s) => (
                    <Bucket
                      key={s.requirement.id}
                      id={s.requirement.id}
                      enabled={canDrop(s.requirement.id)}
                      dragging={Boolean(drag)}
                      header={<ReqHeader s={s} done={vm.progress.doneReqIds.includes(s.requirement.id)} states={vm.states} />}
                    >
                      {s.matched.map((c) => chip(c, s.requirement.id))}
                      {!s.satisfied && (
                        <Link
                          href={`/dashboard?ask=${encodeURIComponent(`Help me satisfy "${s.requirement.label}". Pick the best course(s) for my career goal and add them to a quarter that fits my workload.`)}`}
                          className="self-center text-[11px] font-medium text-accent-text hover:underline"
                        >
                          {(s.requirement.count ?? 1) - s.matched.length} more needed · ask the assistant
                        </Link>
                      )}
                    </Bucket>
                  ))}
                </div>
              </section>
            ))}
          </div>

          <aside className="space-y-3 lg:sticky lg:top-[72px]">
            <Bucket
              id={ELECTIVE_BUCKET}
              enabled={canDrop(ELECTIVE_BUCKET)}
              dragging={Boolean(drag)}
              tall
              header={
                <>
                  <span className="flex-1 text-[13px] font-medium">General Electives</span>
                  <span className="text-xs text-muted">{r.electives.length}</span>
                </>
              }
              help="Count toward your 180 units, not a specific requirement."
            >
              {r.electives.map((c) => chip(c, ELECTIVE_BUCKET))}
            </Bucket>
            <Bucket
              id={UNAPPLIED_BUCKET}
              enabled={canDrop(UNAPPLIED_BUCKET)}
              dragging={Boolean(drag)}
              tall
              header={
                <>
                  <span className="flex-1 text-[13px] font-medium">Not Yet Applied</span>
                  <span className="text-xs text-muted">{r.unapplied.length}</span>
                </>
              }
              help="Won't count toward your degree (e.g. a class you might drop)."
            >
              {r.unapplied.map((c) => chip(c, UNAPPLIED_BUCKET))}
            </Bucket>
            <p className="px-1 text-xs leading-relaxed text-muted">
              <span className="font-medium">Red dot</span> = moved by you (× to undo). <span className="font-medium text-warn">!</span> = COLLEGE/PWR class planned after sophomore year. Your official audit is in Axess.
            </p>
          </aside>
        </div>
      </main>

      <DragOverlay dropAnimation={null}>
        {drag && (
          <div className="dept rounded-md px-2 py-1 text-xs font-semibold shadow-lg" style={deptVars(subjectOf(drag.code))}>
            <span className="dept-code">{drag.code}</span>
          </div>
        )}
      </DragOverlay>

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 left-1/2 z-[60] max-w-xl -translate-x-1/2 rounded-md border px-4 py-2.5 text-sm shadow-lg fade-in ${toast.kind === "error" ? "border-bad/30 bg-bad-soft text-bad" : "border-line bg-surface text-foreground"}`}
        >
          {toast.text}
        </div>
      )}
    </DndContext>
  );
}

function ReqHeader({ s, done, states }: { s: RequirementStatus; done: boolean; states: Record<string, CourseState> }) {
  const need = s.requirement.count ?? 1;
  const nDone = s.matched.filter((c) => states[c] === "completed").length;
  const counted = s.matched.slice(0, need);
  // one status format: Done / "1 of 2 done" / In progress / Planned / Missing ("Done" comes from completed courses alone)
  const status = done
    ? "Done"
    : !s.satisfied
      ? "Missing"
      : nDone > 0 && need > 1
        ? `${Math.min(nDone, need)} of ${need} done`
        : counted.every((c) => states[c] !== "planned")
          ? "In progress"
          : "Planned";
  return (
    <>
      {done ? (
        <CheckIcon className="h-3.5 w-3.5 shrink-0 text-ok" />
      ) : status === "In progress" ? (
        <HalfCircleIcon className="h-3.5 w-3.5 shrink-0 text-accent-text" />
      ) : (
        <CircleIcon className="h-3.5 w-3.5 shrink-0 text-muted" />
      )}
      <span className="flex-1 text-[13px] font-medium">{titleCase(s.requirement.label)}</span>
      <span className={`text-[11px] ${done ? "text-ok" : !s.satisfied ? "font-medium text-bad" : "text-muted"}`} title={`${nDone} of ${need} completed; ${Math.min(s.matched.length, need)} of ${need} including planned`}>
        {status}
      </span>
    </>
  );
}

function Bucket({
  id,
  enabled,
  dragging,
  header,
  help,
  tall,
  children,
}: {
  id: string;
  enabled: boolean;
  dragging: boolean;
  header: React.ReactNode;
  help?: string;
  tall?: boolean;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled: !enabled });
  const state = !dragging ? "border-line" : !enabled ? "border-line opacity-40" : isOver ? "border-accent bg-accent-soft" : "border-dashed border-accent/60";
  return (
    <div ref={setNodeRef} className={`rounded-lg border bg-surface p-2.5 transition-[opacity,background-color,border-color] ${state}`}>
      <div className="flex items-center gap-2">{header}</div>
      {help && <p className="mt-0.5 text-[11px] leading-snug text-muted">{help}</p>}
      <div className={`mt-2 flex flex-wrap gap-1 ${tall ? "min-h-[64px]" : "min-h-[26px]"}`}>{children}</div>
    </div>
  );
}

function Chip({
  code,
  bucket,
  title,
  state,
  manual,
  warning,
  onReset,
}: {
  code: string;
  bucket: string;
  title?: string;
  state: CourseState;
  manual: boolean;
  /** e.g. a COLLEGE course placed after sophomore year */
  warning?: string;
  onReset: () => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `${bucket}::${code}` });
  return (
    <span
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      title={`${title ?? code} · ${STATE_LABEL[state]}${warning ? ` · ${warning}` : ""}`}
      className={`dept inline-flex cursor-grab items-center gap-1 rounded-md py-0.5 pl-2 text-xs font-semibold active:cursor-grabbing ${manual ? "pr-1" : "pr-2"} ${isDragging ? "opacity-30" : STATE_CLASS[state]}`}
      style={deptVars(subjectOf(code))}
    >
      {manual && <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-label="Moved by hand" />}
      <span className="dept-code">{code}</span>
      <StateIcon state={state} className="h-2.5 w-2.5" />
      {warning && <span className="font-normal text-warn" aria-label={warning}>!</span>}
      {manual && (
        <button
          className="rounded p-0.5 text-muted hover:bg-surface-2 hover:text-foreground"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onReset}
          aria-label={`Return ${code} to automatic matching`}
        >
          <XIcon className="h-3 w-3" />
        </button>
      )}
    </span>
  );
}

"use client";

import { useState } from "react";
import { deptVars } from "@/lib/colors";
import { StarIcon, SwapIcon, TrashIcon, XIcon } from "../Icons";
import type { CourseState } from "@/lib/progress";
import { STATE_LABEL, StateIcon } from "../Progress";
import type { Course, PlanItem } from "@/lib/types";
import Difficulty from "./Difficulty";
import { repeatable } from "@/lib/repeatable";

type Similar = Course & { why: string };

const SOURCE_LABEL: Record<Course["hoursSource"], { text: string; cls: string; tip: string }> = {
  reference: { text: "From OnCourse reviews", cls: "bg-ok-soft text-ok", tip: "Average weekly hours students reported on OnCourse" },
  estimate: { text: "Estimated", cls: "bg-surface-2 text-muted", tip: "Estimated from similar courses with OnCourse data" },
  formula: { text: "Rough estimate", cls: "bg-warn-soft text-warn", tip: "Based on units and department averages" },
};

export default function CourseHoverCard({
  course,
  item,
  state,
  rect,
  pinned,
  starred,
  onEnter,
  onLeave,
  onClose,
  onRemove,
  onSwap,
  onToggleStar,
}: {
  course: Course;
  item: PlanItem;
  state: CourseState;
  rect: DOMRect;
  pinned: boolean;
  starred: string[];
  onEnter: () => void;
  onLeave: () => void;
  onClose: () => void;
  onRemove: () => void;
  onSwap: (newCode: string) => void;
  onToggleStar: (prof: string) => void;
}) {
  const [similar, setSimilar] = useState<Similar[] | null>(null);
  const [loading, setLoading] = useState(false);
  const src = SOURCE_LABEL[course.hoursSource];
  const taken = item.status === "taken";

  // position: to the right of the card, or left if there's no room; clamp vertically
  const width = 340;
  const fitsRight = rect.right + 10 + width < window.innerWidth;
  const fitsLeft = rect.left - width - 10 > 0;
  const left = fitsRight ? rect.right + 10 : fitsLeft ? rect.left - width - 10 : Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
  const top = fitsRight || fitsLeft ? Math.min(Math.max(8, rect.top - 10), window.innerHeight - 460) : Math.min(rect.bottom + 8, window.innerHeight - 300);
  const maxHeight = window.innerHeight - Math.max(8, top) - 12;

  async function loadSimilar() {
    setLoading(true);
    const res = await fetch(`/api/courses/${encodeURIComponent(course.code)}/similar`);
    setSimilar((await res.json()).courses ?? []);
    setLoading(false);
  }

  return (
    <div
      className="fixed z-50 overflow-auto rounded-lg border border-line bg-surface p-4 shadow-xl fade-in"
      style={{ left, top: Math.max(8, top), width, maxHeight }}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="dept-code text-xs font-semibold" style={deptVars(course.subject)}>
              {course.code}
            </span>
            <span className={`chip ${state === "completed" ? "bg-ok-soft text-ok" : state === "inProgress" ? "bg-accent-soft text-accent-text" : ""}`}>
              <StateIcon state={state} /> {STATE_LABEL[state]}
            </span>
          </div>
          <h3 className="mt-0.5 font-semibold leading-snug">{course.title}</h3>
        </div>
        {pinned && (
          <button onClick={onClose} className="rounded p-1 text-muted hover:bg-surface-2 hover:text-foreground" aria-label="Close">
            <XIcon />
          </button>
        )}
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-md border border-line bg-line text-sm">
        <div className="bg-surface p-2">
          <dt className="label">Hours / week</dt>
          <dd className="mt-0.5 font-semibold">
            {course.hrsWeek} <span className="text-xs font-normal text-muted">({course.hrsLow ?? "?"}–{course.hrsHigh ?? "?"})</span>
          </dd>
        </div>
        <div className="bg-surface p-2">
          <dt className="label">Difficulty</dt>
          <dd className="mt-1.5 flex items-center gap-1.5">
            <Difficulty value={course.difficulty} size={7} /> <span className="text-xs text-muted">{course.difficulty}/5</span>
          </dd>
        </div>
        <div className="bg-surface p-2">
          <dt className="label">Units</dt>
          <dd className="mt-0.5 font-semibold">{course.unitsMin === course.unitsMax ? course.unitsMax : `${course.unitsMin}–${course.unitsMax}`}</dd>
        </div>
      </dl>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
        <span className={`chip ${src.cls}`} title={src.tip}>{src.text}</span>
        <span className={course.offeredNote ? "text-warn" : undefined}>{course.offeredNote ?? `Offered ${course.terms.join(", ")}`}</span>
        {repeatable(course.code) && <span>Repeatable for credit, up to {repeatable(course.code).maxUnits} units</span>}
        {course.hoursSource === "estimate" && course.anchors && course.anchors.length > 0 && <span>· based on similar courses ({course.anchors.join(", ")})</span>}
      </div>

      <Section title="Key skills">
        {course.skills.length ? (
          <div className="flex flex-wrap gap-1">{course.skills.map((s) => <span key={s} className="chip">{s}</span>)}</div>
        ) : (
          <span className="text-sm text-muted">Not available</span>
        )}
      </Section>

      <Section title="Prerequisites">
        {course.prereqs.length ? (
          <div className="flex flex-wrap gap-1">{course.prereqs.map((p) => <span key={p} className="chip">{p}</span>)}</div>
        ) : (
          <span className="text-sm text-muted">{course.prereqText || "None listed"}</span>
        )}
      </Section>

      <Section title="Instructors">
        {course.instructors.length ? (
          <div className="flex flex-wrap gap-1">
            {course.instructors.map((p) => {
              const on = starred.includes(p);
              return (
                <button
                  key={p}
                  onClick={() => onToggleStar(p)}
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs ${on ? "border-warn/40 bg-warn-soft text-warn" : "border-line hover:bg-surface-2"}`}
                  title={on ? "Remove from saved professors" : "Save professor: the planner will favor their courses"}
                >
                  <StarIcon filled={on} className="h-3 w-3" /> {p}
                </button>
              );
            })}
          </div>
        ) : (
          <span className="text-sm text-muted">TBA</span>
        )}
      </Section>

      {course.ways.length > 0 && (
        <Section title="Satisfies">
          <div className="flex flex-wrap gap-1">{course.ways.map((w) => <span key={w} className="chip">{w}</span>)}</div>
        </Section>
      )}

      {item.rationale && (
        <Section title="Why this quarter">
          <p className="text-sm leading-relaxed">{item.rationale}</p>
        </Section>
      )}

      {!taken && (
        <div className="mt-3 border-t border-line pt-3">
          {!pinned && <p className="mb-2 text-[11px] text-muted">Click the course to pin this panel.</p>}
          <div className="flex gap-2">
            <button className="btn btn-ghost btn-sm" onClick={loadSimilar} disabled={loading}>
              <SwapIcon className="h-3.5 w-3.5" /> {loading ? "Finding…" : "Find similar"}
            </button>
            <button className="btn btn-ghost btn-sm text-bad" onClick={onRemove}>
              <TrashIcon className="h-3.5 w-3.5" /> Remove
            </button>
          </div>
          {similar && (
            <div className="mt-2 space-y-1">
              {similar.length === 0 && <p className="text-sm text-muted">No close alternatives found.</p>}
              {similar.map((s) => (
                <div key={s.code} className="flex items-center gap-2 rounded-md border border-line p-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm">
                      <span className="dept-code font-semibold" style={deptVars(s.subject)}>{s.code}</span> {s.title}
                    </div>
                    <div className="text-[11px] text-muted">
                      {s.hrsWeek} hrs/week · difficulty {s.difficulty}/5 · {s.terms.join("/")} · {s.why}
                    </div>
                  </div>
                  <button className="btn btn-primary btn-sm" onClick={() => onSwap(s.code)}>
                    Swap
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <p className="mt-3 line-clamp-4 text-xs leading-relaxed text-muted">{course.description}</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-3">
      <div className="label mb-1">{title}</div>
      {children}
    </div>
  );
}

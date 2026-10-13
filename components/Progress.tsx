import type { CourseState, DegreeProgress } from "@/lib/progress";
import { CheckIcon, CircleIcon, HalfCircleIcon } from "./Icons";

/** Visual treatment per course state, shared by every page. */
export const STATE_CLASS: Record<CourseState, string> = {
  completed: "opacity-55",
  inProgress: "ring-1 ring-accent/50",
  planned: "",
};

export function StateIcon({ state, className = "h-3 w-3" }: { state: CourseState; className?: string }) {
  if (state === "completed") return <CheckIcon className={`${className} text-ok`} />;
  if (state === "inProgress") return <HalfCircleIcon className={`${className} text-accent-text`} />;
  return null;
}

export const STATE_LABEL: Record<CourseState, string> = { completed: "Completed", inProgress: "In progress", planned: "Planned" };

export function StateLegend({ suggested = false }: { suggested?: boolean }) {
  // "Suggested" = added by the planner or assistant (dashed); everything else was placed by the student
  return (
    <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
      <span className="inline-flex items-center gap-1">
        <span className="inline-flex items-center gap-1 rounded border border-line bg-surface-2 px-1.5 py-0.5 opacity-55">
          <CheckIcon className="h-3 w-3 text-ok" /> Completed
        </span>
      </span>
      <span className="inline-flex items-center gap-1 rounded border border-line px-1.5 py-0.5 ring-1 ring-accent/50">
        <HalfCircleIcon className="h-3 w-3 text-accent-text" /> In progress
      </span>
      <span className="inline-flex items-center gap-1 rounded border border-line px-1.5 py-0.5">
        <CircleIcon className="h-3 w-3" /> {suggested ? "Planned by you" : "Planned"}
      </span>
      {suggested && <span className="inline-flex items-center gap-1 rounded border border-dashed border-muted/60 px-1.5 py-0.5">Suggested</span>}
    </div>
  );
}

/** Degree progress in one plain line plus a bar: units done, in progress, where the plan ends up, requirements. */
export function ProgressTracker({ p }: { p: DegreeProgress }) {
  const w = (u: number) => `${Math.min(100, (u / p.requiredUnits) * 100)}%`;
  const plannedOnly = Math.max(0, p.plannedUnits - p.completedUnits - p.inProgressUnits);
  const allCovered = p.plannedReqs >= p.totalReqs;
  return (
    <div>
      <p className="text-sm text-muted">
        <span className="font-semibold text-foreground">
          {p.completedUnits} of {p.requiredUnits} units done ({p.completedPct}%)
        </span>
        {p.inProgressUnits > 0 && <> · {p.inProgressUnits} in progress</>} · your plan reaches {p.plannedUnits} ·{" "}
        <span className={`font-semibold ${allCovered ? "text-foreground" : "text-bad"}`}>
          {allCovered ? `all ${p.totalReqs} requirements covered` : `${p.plannedReqs} of ${p.totalReqs} requirements covered`}
        </span>{" "}
        ({p.completedReqs} done)
      </p>
      <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`${p.completedPct}% completed, ${p.plannedPct}% planned`}>
        <div className="bg-accent" style={{ width: w(p.completedUnits) }} title={`Done: ${p.completedUnits} units`} />
        <div className="bg-accent/45" style={{ width: w(p.inProgressUnits) }} title={`In progress: ${p.inProgressUnits} units`} />
        <div className="bg-accent/15" style={{ width: w(plannedOnly) }} title={`Planned: ${plannedOnly} units`} />
      </div>
    </div>
  );
}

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

/** Degree progress as four short labeled figures plus a bar: done, in progress, plan total, requirements. */
export function ProgressTracker({ p }: { p: DegreeProgress }) {
  const w = (u: number) => `${Math.min(100, (u / p.requiredUnits) * 100)}%`;
  const plannedOnly = Math.max(0, p.plannedUnits - p.completedUnits - p.inProgressUnits);
  const allCovered = p.plannedReqs >= p.totalReqs;
  const stats: { label: string; value: string; sub: string; bad?: boolean }[] = [
    { label: "Units Completed", value: `${p.completedUnits} of ${p.requiredUnits}`, sub: `${p.completedPct}% of your degree` },
    { label: "In Progress", value: `${p.inProgressUnits} units`, sub: "This quarter" },
    { label: "Plan Total", value: `${p.plannedUnits} units`, sub: p.plannedUnits >= p.requiredUnits ? "Meets the unit total" : `${p.requiredUnits - p.plannedUnits} units short` },
    {
      label: "Requirements",
      value: allCovered ? `All ${p.totalReqs} covered` : `${p.plannedReqs} of ${p.totalReqs} covered`,
      sub: `${p.completedReqs} completed`,
      bad: !allCovered,
    },
  ];
  return (
    <div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label}>
            <dt className="label">{s.label}</dt>
            <dd className={`mt-0.5 text-base font-semibold ${s.bad ? "text-bad" : ""}`}>{s.value}</dd>
            <dd className="text-xs text-muted">{s.sub}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`${p.completedPct}% completed, ${p.plannedPct}% planned`}>
        <div className="bg-accent" style={{ width: w(p.completedUnits) }} title={`Completed: ${p.completedUnits} units`} />
        <div className="bg-accent/45" style={{ width: w(p.inProgressUnits) }} title={`In progress: ${p.inProgressUnits} units`} />
        <div className="bg-accent/15" style={{ width: w(plannedOnly) }} title={`Planned: ${plannedOnly} units`} />
      </div>
    </div>
  );
}

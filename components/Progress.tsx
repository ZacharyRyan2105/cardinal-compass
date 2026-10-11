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

export function StateLegend() {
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
        <CircleIcon className="h-3 w-3" /> Planned
      </span>
    </div>
  );
}

/** Completed vs. planned degree progress: units, % of the degree, and requirements. */
export function ProgressTracker({ p }: { p: DegreeProgress }) {
  const w = (u: number) => `${Math.min(100, (u / p.requiredUnits) * 100)}%`;
  const plannedOnly = Math.max(0, p.plannedUnits - p.completedUnits - p.inProgressUnits);
  return (
    <div>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-4">
        <Cell label="Completed units" value={`${p.completedUnits} / ${p.requiredUnits}`} sub={`${p.completedPct}% of degree`} strong />
        <Cell label="In progress" value={`${p.inProgressUnits} units`} sub="this quarter" />
        <Cell label="Planned total" value={`${p.plannedUnits} / ${p.requiredUnits}`} sub={`${p.plannedPct}% of degree when finished`} />
        <Cell label="Requirements" value={`${p.completedReqs} done · ${p.plannedReqs} planned`} sub={`of ${p.totalReqs}`} />
      </div>
      <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`${p.completedPct}% completed, ${p.plannedPct}% planned`}>
        <div className="bg-accent" style={{ width: w(p.completedUnits) }} title={`Completed: ${p.completedUnits} units`} />
        <div className="bg-accent/45" style={{ width: w(p.inProgressUnits) }} title={`In progress: ${p.inProgressUnits} units`} />
        <div className="bg-accent/15" style={{ width: w(plannedOnly) }} title={`Planned: ${plannedOnly} units`} />
      </div>
      <div className="mt-1.5 flex flex-wrap gap-4 text-[11px] text-muted">
        <Key cls="bg-accent" text={`Completed ${p.completedUnits}u`} />
        <Key cls="bg-accent/45" text={`In progress ${p.inProgressUnits}u`} />
        <Key cls="bg-accent/15" text={`Planned ${plannedOnly}u`} />
      </div>
    </div>
  );
}

function Cell({ label, value, sub, strong }: { label: string; value: string; sub: string; strong?: boolean }) {
  return (
    <div className="bg-surface px-3 py-2">
      <div className="label">{label}</div>
      <div className={`mt-0.5 text-sm ${strong ? "font-semibold" : "font-medium"}`}>{value}</div>
      <div className="text-[11px] text-muted">{sub}</div>
    </div>
  );
}

function Key({ cls, text }: { cls: string; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2 w-2 rounded-sm ${cls}`} /> {text}
    </span>
  );
}

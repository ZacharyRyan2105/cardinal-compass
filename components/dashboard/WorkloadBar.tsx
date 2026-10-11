import { LOAD_STYLE } from "@/lib/colors";
import { workloadLevel } from "@/lib/hours";

export default function WorkloadBar({ hours, target, units }: { hours: number; target: number; units: number }) {
  const level = workloadLevel(hours, target);
  const s = LOAD_STYLE[level];
  const pct = Math.min(100, (hours / (target * 1.3)) * 100);
  return (
    <div title={`${hours} of your ${target} hrs/week target`}>
      <div className="relative h-1.5 overflow-hidden rounded-full bg-surface-2">
        <div className="absolute inset-y-0 left-0 rounded-full transition-all" style={{ width: `${pct}%`, background: s.bar }} />
        <div className="absolute inset-y-0 w-px bg-muted/50" style={{ left: `${(1 / 1.3) * 100}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted">
        <span className={level === "overload" ? "font-medium text-bad" : ""}>
          {hours} h/wk · {s.label}
        </span>
        <span>{units} units</span>
      </div>
    </div>
  );
}

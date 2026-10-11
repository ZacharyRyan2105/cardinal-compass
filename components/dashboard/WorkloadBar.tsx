import { LOAD_COLORS } from "@/lib/colors";
import { workloadLevel } from "@/lib/hours";

export default function WorkloadBar({ hours, target, units }: { hours: number; target: number; units: number }) {
  const level = workloadLevel(hours, target);
  const c = LOAD_COLORS[level];
  const pct = Math.min(100, (hours / (target * 1.3)) * 100);
  return (
    <div title={`${hours} of your ${target} hrs/week target`}>
      <div className="relative h-2.5 overflow-hidden rounded-full bg-[#f0ebf7]">
        <div className="absolute inset-y-0 left-0 rounded-full transition-all" style={{ width: `${pct}%`, background: c.bar }} />
        {/* target marker */}
        <div className="absolute inset-y-0 w-0.5 bg-[#6f6787]/40" style={{ left: `${(1 / 1.3) * 100}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] font-bold text-muted">
        <span>
          {c.emoji} {hours}h/wk · {c.label}
        </span>
        <span>{units}u</span>
      </div>
    </div>
  );
}

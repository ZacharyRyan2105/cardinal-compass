"use client";

import type { RequirementReport } from "@/lib/requirements";
import type { RequirementStatus } from "@/lib/types";

export default function RequirementsPanel({ report, onAsk }: { report: RequirementReport; onAsk: (prompt: string) => void }) {
  const groups = new Map<string, RequirementStatus[]>();
  for (const s of [...report.major, ...report.general]) {
    const k = s.requirement.category;
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }
  const unitsPct = Math.min(100, (report.units.planned / report.units.required) * 100);
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#faf7ff] p-3">
        <div className="flex justify-between text-sm font-extrabold">
          <span>🎓 Units</span>
          <span>
            {report.units.planned} / {report.units.required}
          </span>
        </div>
        <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-[#ece4f5]">
          <div className="h-full rounded-full bg-accent" style={{ width: `${unitsPct}%` }} />
        </div>
        <div className="mt-2 text-sm font-bold">
          ✅ {report.satisfiedCount} of {report.totalCount} requirements planned
        </div>
      </div>

      {[...groups.entries()].map(([cat, list]) => (
        <div key={cat}>
          <div className="mb-1 text-[11px] font-extrabold tracking-wide text-muted">{cat.toUpperCase()}</div>
          <div className="space-y-1">
            {list.map((s) => (
              <div key={s.requirement.id} className={`rounded-xl border-2 px-2.5 py-1.5 ${s.satisfied ? "border-[#cdeed6] bg-[#f3fbf5]" : "border-[#ffd9b3] bg-[#fff8f0]"}`}>
                <div className="flex items-center gap-2 text-[13px] font-bold">
                  <span>{s.satisfied ? "✅" : "⏳"}</span>
                  <span className="flex-1">{s.requirement.label}</span>
                  <span className="text-xs text-muted">{s.detail}</span>
                </div>
                {s.matched.length > 0 && <div className="ml-6 text-[11px] text-muted">{s.matched.join(", ")}</div>}
                {!s.satisfied && (
                  <button
                    className="ml-6 mt-0.5 text-[11px] font-extrabold text-accent hover:underline"
                    onClick={() => onAsk(`Help me satisfy "${s.requirement.label}". Pick the best course(s) for my career goal and add them to a quarter that fits my workload.`)}
                  >
                    ✨ Ask AI to fill this
                  </button>
                )}
                {s.requirement.note && !s.satisfied && <div className="ml-6 text-[10.5px] text-muted">{s.requirement.note}</div>}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

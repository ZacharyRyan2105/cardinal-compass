"use client";

import type { RequirementReport } from "@/lib/requirements";
import type { RequirementStatus } from "@/lib/types";
import { CheckIcon, CircleIcon } from "../Icons";

export default function RequirementsPanel({ report, onAsk }: { report: RequirementReport; onAsk: (prompt: string) => void }) {
  const groups = new Map<string, RequirementStatus[]>();
  for (const s of [...report.major, ...report.general]) {
    const k = s.requirement.category;
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }
  const unitsPct = Math.min(100, (report.units.planned / report.units.required) * 100);
  return (
    <div className="space-y-4">
      <div className="rounded-md border border-line p-3">
        <div className="flex justify-between text-sm">
          <span className="font-medium">Units planned</span>
          <span className="text-muted">
            {report.units.planned} / {report.units.required}
          </span>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full rounded-full bg-accent" style={{ width: `${unitsPct}%` }} />
        </div>
        <div className="mt-2 text-sm text-muted">
          {report.satisfiedCount} of {report.totalCount} requirements planned
        </div>
      </div>

      {[...groups.entries()].map(([cat, list]) => (
        <section key={cat}>
          <h4 className="label mb-1">{cat}</h4>
          <ul className="divide-y divide-line rounded-md border border-line">
            {list.map((s) => (
              <li key={s.requirement.id} className="px-2.5 py-2">
                <div className="flex items-start gap-2 text-[13px]">
                  {s.satisfied ? <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" /> : <CircleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />}
                  <span className="flex-1">{s.requirement.label}</span>
                  <span className="text-xs text-muted">{s.detail}</span>
                </div>
                {s.matched.length > 0 && <div className="ml-5.5 pl-0.5 text-[11px] text-muted">{s.matched.join(", ")}</div>}
                {!s.satisfied && (
                  <button
                    className="ml-5.5 mt-0.5 pl-0.5 text-[11px] font-medium text-accent-text hover:underline"
                    onClick={() => onAsk(`Help me satisfy "${s.requirement.label}". Pick the best course(s) for my career goal and add them to a quarter that fits my workload.`)}
                  >
                    Ask the assistant to fill this
                  </button>
                )}
                {s.requirement.note && !s.satisfied && <div className="ml-5.5 pl-0.5 text-[11px] text-muted">{s.requirement.note}</div>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

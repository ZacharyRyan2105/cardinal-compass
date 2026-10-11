"use client";

import { useEffect, useState } from "react";
import AddCourseButton from "./AddCourseButton";
import { StarIcon } from "./Icons";
import type { CourseState } from "@/lib/progress";
import { STATE_LABEL, StateIcon } from "./Progress";
import type { ProfessorInfo } from "@/lib/professors";

export default function ProfessorsClient({
  starred: initialStarred,
  inPlan,
  planCodes,
  states,
}: {
  states: Record<string, CourseState>;
  starred: ProfessorInfo[];
  inPlan: { name: string; codes: string[] }[];
  planCodes: string[];
}) {
  const [starred, setStarred] = useState(initialStarred);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<ProfessorInfo[]>([]);

  useEffect(() => {
    if (!q.trim()) return;
    const t = setTimeout(async () => setResults((await (await fetch(`/api/professors?q=${encodeURIComponent(q)}`)).json()).professors ?? []), 200);
    return () => clearTimeout(t);
  }, [q]);

  const isStarred = (n: string) => starred.some((s) => s.name === n);
  async function toggle(p: ProfessorInfo) {
    const on = !isStarred(p.name);
    await fetch("/api/professors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: p.name, starred: on }) });
    setStarred(on ? [...starred, p] : starred.filter((s) => s.name !== p.name));
  }

  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 px-4 py-6">
      <section className="card p-5">
        <h1 className="text-2xl font-semibold tracking-tight">Saved professors</h1>
        <p className="mt-1 text-sm text-muted">Save professors you like. The planner and assistant favor their courses when choosing electives and WAYS.</p>
        <input className="input mt-4" placeholder="Search by professor name or course code" value={q} onChange={(e) => setQ(e.target.value)} />
        {q.trim() && (
          <div className="mt-3 space-y-2">
            {results.map((p) => (
              <ProfCard key={p.name} p={p} on={isStarred(p.name)} onToggle={() => toggle(p)} planCodes={planCodes} states={states} />
            ))}
            {results.length === 0 && <p className="text-sm text-muted">No matches.</p>}
          </div>
        )}
      </section>

      <section className="card p-5">
        <h2 className="font-semibold">Saved ({starred.length})</h2>
        <div className="mt-3 space-y-2">
          {starred.map((p) => (
            <ProfCard key={p.name} p={p} on onToggle={() => toggle(p)} planCodes={planCodes} states={states} />
          ))}
          {starred.length === 0 && <p className="text-sm text-muted">No saved professors yet. Search above, or save one from a course&apos;s details panel on your plan.</p>}
        </div>
      </section>

      <section className="card p-5">
        <h2 className="font-semibold">Instructors in your plan</h2>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {inPlan.map((p) => {
            const on = isStarred(p.name);
            return (
              <button
                key={p.name}
                onClick={() => toggle({ name: p.name, courses: [] })}
                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs ${on ? "border-warn/40 bg-warn-soft text-warn" : "border-line hover:bg-surface-2"}`}
              >
                <StarIcon filled={on} className="h-3 w-3" /> {p.name} <span className="text-muted">· {p.codes.join(", ")}</span>
              </button>
            );
          })}
        </div>
      </section>
    </main>
  );
}

function ProfCard({ p, on, onToggle, planCodes, states }: { p: ProfessorInfo; on: boolean; onToggle: () => void; planCodes: string[]; states: Record<string, CourseState> }) {
  return (
    <div className="rounded-md border border-line p-3">
      <div className="flex items-center gap-2">
        <button onClick={onToggle} className={on ? "text-warn" : "text-muted hover:text-foreground"} aria-label={on ? "Remove from saved" : "Save professor"}>
          <StarIcon filled={on} />
        </button>
        <span className="text-sm font-medium">{p.name}</span>
        <span className="text-xs text-muted">
          {p.courses.length} course{p.courses.length === 1 ? "" : "s"} this year
        </span>
      </div>
      <ul className="mt-1.5 space-y-1 pl-6">
        {p.courses.slice(0, 6).map((c) => (
          <li key={c.code} className={`flex items-center gap-2 text-sm ${states[c.code] === "completed" ? "opacity-55" : ""}`}>
            <span className="w-20 shrink-0 font-medium">{c.code}</span>
            <span className="flex-1 truncate text-muted">{c.title}</span>
            <span className="text-xs text-muted">
              {c.hrsWeek}h · {c.terms.join("/")}
            </span>
            {planCodes.includes(c.code) ? (
              <span className="chip">
                <StateIcon state={states[c.code] ?? "planned"} /> {STATE_LABEL[states[c.code] ?? "planned"]}
              </span>
            ) : (
              <AddCourseButton code={c.code} />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

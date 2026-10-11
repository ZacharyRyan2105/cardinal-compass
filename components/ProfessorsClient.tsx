"use client";

import { useEffect, useState } from "react";
import AddCourseButton from "./AddCourseButton";
import type { ProfessorInfo } from "@/lib/professors";

export default function ProfessorsClient({
  starred: initialStarred,
  inPlan,
  planCodes,
}: {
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
      <section className="card p-6" style={{ background: "linear-gradient(120deg,#fff8d9,#fff3e8)" }}>
        <h1 className="font-display text-3xl font-semibold">⭐ Professors you love</h1>
        <p className="text-sm text-muted">Star professors and the planner (and chat) will favor their courses when picking electives and WAYS.</p>
        <input className="input mt-4" placeholder="Search professors by name or course (e.g. Piech, CS 109)…" value={q} onChange={(e) => setQ(e.target.value)} />
        {q.trim() && (
          <div className="mt-3 space-y-2">
            {results.map((p) => (
              <ProfCard key={p.name} p={p} on={isStarred(p.name)} onToggle={() => toggle(p)} planCodes={planCodes} />
            ))}
            {results.length === 0 && <p className="text-sm text-muted">No matches.</p>}
          </div>
        )}
      </section>

      <section className="card p-5">
        <h2 className="font-display text-xl font-semibold">Your starred professors ({starred.length})</h2>
        <div className="mt-3 space-y-2">
          {starred.map((p) => (
            <ProfCard key={p.name} p={p} on onToggle={() => toggle(p)} planCodes={planCodes} />
          ))}
          {starred.length === 0 && <p className="text-sm text-muted">None yet. Search above, or star a professor from any course&apos;s hover card on your plan.</p>}
        </div>
      </section>

      <section className="card p-5">
        <h2 className="font-display text-xl font-semibold">👩‍🏫 Teaching courses in your plan</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {inPlan.map((p) => (
            <button
              key={p.name}
              onClick={() => toggle({ name: p.name, courses: [] })}
              className={`chip border-2 text-sm ${isStarred(p.name) ? "border-[#f6dd7c] bg-[#fff8d9] text-[#8a6b00]" : "border-line bg-white"}`}
            >
              {isStarred(p.name) ? "⭐" : "☆"} {p.name} <span className="text-muted">· {p.codes.join(", ")}</span>
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}

function ProfCard({ p, on, onToggle, planCodes }: { p: ProfessorInfo; on: boolean; onToggle: () => void; planCodes: string[] }) {
  return (
    <div className="rounded-2xl border-2 border-line bg-white p-3">
      <div className="flex items-center gap-2">
        <button onClick={onToggle} className="text-xl" aria-label={on ? "Unstar" : "Star"}>
          {on ? "⭐" : "☆"}
        </button>
        <span className="font-bold">{p.name}</span>
        <span className="text-xs text-muted">{p.courses.length} course{p.courses.length === 1 ? "" : "s"} this year</span>
      </div>
      <div className="mt-1 space-y-1 pl-8">
        {p.courses.slice(0, 6).map((c) => (
          <div key={c.code} className="flex items-center gap-2 text-sm">
            <span className="font-bold">{c.code}</span>
            <span className="flex-1 truncate text-muted">{c.title}</span>
            <span className="text-xs text-muted">
              {c.hrsWeek}h · {c.terms.join("/")}
            </span>
            {planCodes.includes(c.code) ? <span className="chip bg-[#e5f7ea] text-[#22703c]">in plan</span> : <AddCourseButton code={c.code} />}
          </div>
        ))}
      </div>
    </div>
  );
}

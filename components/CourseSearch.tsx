"use client";

import { useEffect, useRef, useState } from "react";
import type { Course } from "@/lib/types";
import { deptVars } from "@/lib/colors";

/** Debounced catalog search with a dropdown. Calls onPick with the chosen course. */
export default function CourseSearch({
  onPick,
  placeholder = "Search by code, title, skill, or instructor",
  exclude = [],
}: {
  onPick: (c: Course) => void;
  placeholder?: string;
  exclude?: string[];
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Course[]>([]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!q.trim()) return;
    const t = setTimeout(async () => {
      const res = await fetch(`/api/courses/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      setResults(data.courses ?? []);
      setOpen(true);
    }, 180);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const shown = q.trim() ? results.filter((c) => !exclude.includes(c.code)) : [];
  return (
    <div className="relative" ref={box}>
      <input className="input" value={q} placeholder={placeholder} onChange={(e) => setQ(e.target.value)} onFocus={() => setOpen(true)} />
      {open && shown.length > 0 && (
        <div className="absolute z-40 mt-1 max-h-72 w-full overflow-auto rounded-md border border-line bg-surface p-1 shadow-lg fade-in">
          {shown.map((c) => (
            <button
              key={c.code}
              type="button"
              className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left hover:bg-surface-2"
              onClick={() => {
                onPick(c);
                setQ("");
                setOpen(false);
              }}
            >
              <span className="dept dept-code shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold" style={deptVars(c.subject)}>
                {c.code}
              </span>
              <span className="truncate text-sm">{c.title}</span>
              <span className="ml-auto shrink-0 text-xs text-muted">
                {c.unitsMax}u · {c.hrsWeek}h/wk · {c.offeredNote ?? c.terms.join("/")}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

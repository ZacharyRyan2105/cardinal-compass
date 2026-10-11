"use client";

import { useEffect, useRef, useState } from "react";
import type { Course } from "@/lib/types";
import { deptStyle } from "@/lib/colors";

/** Debounced catalog search with a dropdown. Calls onPick with the chosen course. */
export default function CourseSearch({
  onPick,
  placeholder = "Search courses (e.g. CS 106B, econometrics, Piech)…",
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
        <div className="absolute z-40 mt-1 max-h-72 w-full overflow-auto rounded-2xl border-2 border-line bg-white p-1 shadow-lg pop">
          {shown.map((c) => {
            const st = deptStyle(c.subject);
            return (
              <button
                key={c.code}
                type="button"
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-[#f8f4ff]"
                onClick={() => {
                  onPick(c);
                  setQ("");
                  setOpen(false);
                }}
              >
                <span className="chip shrink-0" style={{ background: st.bg, color: st.text }}>
                  {st.emoji} {c.code}
                </span>
                <span className="truncate text-sm">{c.title}</span>
                <span className="ml-auto shrink-0 text-xs text-muted">
                  {c.unitsMax}u · {c.hrsWeek}h/wk · {c.terms.join("/")}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

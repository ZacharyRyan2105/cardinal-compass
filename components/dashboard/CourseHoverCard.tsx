"use client";

import { useState } from "react";
import { deptStyle } from "@/lib/colors";
import type { Course, PlanItem } from "@/lib/types";
import Difficulty from "./Difficulty";

type Similar = Course & { why: string };

const SOURCE_LABEL: Record<Course["hoursSource"], { text: string; cls: string; tip: string }> = {
  reference: { text: "OnCourse data", cls: "bg-[#e5f7ea] text-[#22703c]", tip: "Mean weekly hours from OnCourse course evaluations" },
  estimate: { text: "AI estimate", cls: "bg-[#f1e9ff] text-[#5b36b8]", tip: "AI estimate calibrated against 74 OnCourse-verified courses" },
  formula: { text: "Formula estimate", cls: "bg-[#fff3d6] text-[#8a5c00]", tip: "units × rate formula, calibrated per department" },
};

export default function CourseHoverCard({
  course,
  item,
  rect,
  pinned,
  starred,
  onEnter,
  onLeave,
  onClose,
  onRemove,
  onSwap,
  onToggleStar,
}: {
  course: Course;
  item: PlanItem;
  rect: DOMRect;
  pinned: boolean;
  starred: string[];
  onEnter: () => void;
  onLeave: () => void;
  onClose: () => void;
  onRemove: () => void;
  onSwap: (newCode: string) => void;
  onToggleStar: (prof: string) => void;
}) {
  const [similar, setSimilar] = useState<Similar[] | null>(null);
  const [loading, setLoading] = useState(false);
  const st = deptStyle(course.subject);
  const src = SOURCE_LABEL[course.hoursSource];
  const taken = item.status === "taken";

  // position: to the right of the card, or left if there's no room; clamp vertically
  const width = 340;
  const fitsRight = rect.right + 10 + width < window.innerWidth;
  const fitsLeft = rect.left - width - 10 > 0;
  const left = fitsRight ? rect.right + 10 : fitsLeft ? rect.left - width - 10 : Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
  const top = fitsRight || fitsLeft ? Math.min(Math.max(8, rect.top - 10), window.innerHeight - 460) : Math.min(rect.bottom + 8, window.innerHeight - 300);
  const maxHeight = window.innerHeight - Math.max(8, top) - 12;

  async function loadSimilar() {
    setLoading(true);
    const res = await fetch(`/api/courses/${encodeURIComponent(course.code)}/similar`);
    setSimilar((await res.json()).courses ?? []);
    setLoading(false);
  }

  return (
    <div
      className="fixed z-50 overflow-auto rounded-3xl border-2 bg-white p-4 shadow-2xl pop"
      style={{ left, top: Math.max(8, top), width, maxHeight, borderColor: st.border }}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
    >
      <div className="flex items-start gap-2">
        <div className="flex-1">
          <div className="chip" style={{ background: st.bg, color: st.text }}>
            {st.emoji} {course.code}
          </div>
          <h3 className="font-display mt-1 text-lg font-semibold leading-tight">{course.title}</h3>
        </div>
        {pinned && (
          <button onClick={onClose} className="text-xl font-black text-muted hover:text-foreground" aria-label="Close">
            ×
          </button>
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-2xl bg-[#faf7ff] p-2">
          <div className="text-[11px] font-bold text-muted">⏱️ HOURS / WEEK</div>
          <div className="text-xl font-black">
            {course.hrsWeek}
            <span className="text-xs font-bold text-muted">
              {" "}
              ({course.hrsLow ?? "?"}–{course.hrsHigh ?? "?"})
            </span>
          </div>
          <span className={`chip mt-0.5 text-[10px] ${src.cls}`} title={src.tip}>
            {src.text}
          </span>
        </div>
        <div className="rounded-2xl bg-[#faf7ff] p-2">
          <div className="text-[11px] font-bold text-muted">🎯 DIFFICULTY</div>
          <div className="mt-1">
            <Difficulty value={course.difficulty} size={10} />
          </div>
          <div className="mt-1 text-xs font-bold text-muted">
            {course.unitsMin === course.unitsMax ? course.unitsMax : `${course.unitsMin}–${course.unitsMax}`} units · {course.terms.join("/")}
          </div>
        </div>
      </div>
      {course.anchors && course.anchors.length > 0 && (
        <p className="mt-1 text-[11px] text-muted">Estimated by comparison to {course.anchors.join(", ")}.</p>
      )}

      <Section title="🛠️ Key skills">
        <div className="flex flex-wrap gap-1">
          {course.skills.length ? course.skills.map((s) => <span key={s} className="chip bg-[#eef4ff] text-[#2b4fa8]">{s}</span>) : <span className="text-muted">n/a</span>}
        </div>
      </Section>

      <Section title="🔗 Prerequisites">
        {course.prereqs.length ? (
          <div className="flex flex-wrap gap-1">
            {course.prereqs.map((p) => (
              <span key={p} className="chip bg-[#f2eff8] text-muted">{p}</span>
            ))}
          </div>
        ) : (
          <span className="text-sm text-muted">{course.prereqText || "None listed"}</span>
        )}
      </Section>

      <Section title="👩‍🏫 Professor">
        {course.instructors.length ? (
          <div className="flex flex-wrap gap-1">
            {course.instructors.map((p) => {
              const on = starred.includes(p);
              return (
                <button key={p} onClick={() => onToggleStar(p)} className={`chip border-2 ${on ? "border-[#f6dd7c] bg-[#fff8d9] text-[#8a6b00]" : "border-line bg-white text-foreground"}`} title={on ? "Unstar" : "Star this professor: the AI will favor their courses"}>
                  {on ? "⭐" : "☆"} {p}
                </button>
              );
            })}
          </div>
        ) : (
          <span className="text-sm text-muted">TBA</span>
        )}
      </Section>

      {course.ways.length > 0 && (
        <Section title="🧩 Requirements">
          <div className="flex flex-wrap gap-1">
            {course.ways.map((w) => (
              <span key={w} className="chip bg-[#fff0e0] text-[#a5560b]">{w}</span>
            ))}
          </div>
        </Section>
      )}

      {item.rationale && (
        <Section title="💡 Why this quarter">
          <p className="text-sm">{item.rationale}</p>
        </Section>
      )}

      {!taken && (
        <div className="mt-3 border-t-2 border-line pt-3">
          {!pinned && <p className="mb-2 text-[11px] text-muted">Click the card to pin this panel and swap or remove.</p>}
          <div className="flex gap-2">
            <button className="btn btn-ghost px-3 py-1 text-sm" onClick={loadSimilar} disabled={loading}>
              🔄 {loading ? "Finding…" : "Find similar"}
            </button>
            <button className="btn btn-ghost px-3 py-1 text-sm text-cardinal" onClick={onRemove}>
              🗑️ Remove
            </button>
          </div>
          {similar && (
            <div className="mt-2 space-y-1.5">
              {similar.length === 0 && <p className="text-sm text-muted">No close alternatives found.</p>}
              {similar.map((s) => {
                const ss = deptStyle(s.subject);
                return (
                  <div key={s.code} className="flex items-center gap-2 rounded-2xl border-2 border-line p-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-extrabold" style={{ color: ss.text }}>
                        {ss.emoji} {s.code} <span className="font-semibold text-foreground">{s.title}</span>
                      </div>
                      <div className="text-[11px] text-muted">
                        {s.hrsWeek}h/wk · diff {s.difficulty} · {s.terms.join("/")} · {s.why}
                      </div>
                    </div>
                    <button className="btn btn-primary px-2.5 py-1 text-xs" onClick={() => onSwap(s.code)}>
                      Swap
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      <p className="mt-3 line-clamp-4 text-[11.5px] text-muted">{course.description}</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-3">
      <div className="mb-1 text-[11px] font-extrabold tracking-wide text-muted">{title.toUpperCase()}</div>
      {children}
    </div>
  );
}

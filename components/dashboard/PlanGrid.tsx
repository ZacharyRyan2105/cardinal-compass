"use client";

import { useDroppable } from "@dnd-kit/core";
import { useState } from "react";
import CourseSearch from "../CourseSearch";
import CourseCard from "./CourseCard";
import WorkloadBar from "./WorkloadBar";
import { typicalUnits } from "@/lib/hours";
import { QUARTER_NAMES, YEAR_NAMES, type Course, type PlanItem, type Quarter } from "@/lib/types";

export interface GridHandlers {
  onHover: (code: string, el: HTMLElement) => void;
  onLeave: () => void;
  onClick: (code: string, el: HTMLElement) => void;
  onAdd: (code: string, year: number, quarter: Quarter) => void;
}

const QUARTER_EMOJI: Record<Quarter, string> = { Aut: "🍂", Win: "❄️", Spr: "🌸", Sum: "☀️" };

export default function PlanGrid({
  items,
  courses,
  years,
  quarters,
  targetHours,
  priority,
  openSlots,
  handlers,
}: {
  items: PlanItem[];
  courses: Record<string, Course>;
  years: number;
  quarters: Quarter[];
  targetHours: number;
  priority: string[];
  openSlots: { year: number; quarter: Quarter }[];
  handlers: GridHandlers;
}) {
  return (
    <div className="space-y-3">
      {Array.from({ length: years }, (_, y) => y + 1).map((year) => {
        const yearItems = items.filter((i) => i.year === year);
        const units = yearItems.reduce((a, i) => a + (i.units ?? (courses[i.courseCode] ? typicalUnits(courses[i.courseCode]) : 0)), 0);
        return (
          <div key={year} className="card p-3">
            <div className="mb-2 flex items-baseline gap-2 px-1">
              <h3 className="font-display text-lg font-semibold">
                {["🐣", "🌱", "🌿", "🌲", "🎓"][year - 1]} Year {year}: {YEAR_NAMES[year - 1]}
              </h3>
              <span className="text-xs font-bold text-muted">{units} units</span>
            </div>
            <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${quarters.length}, minmax(0, 1fr))` }}>
              {quarters.map((q) => (
                <QuarterCell
                  key={q}
                  year={year}
                  quarter={q}
                  items={yearItems.filter((i) => i.quarter === q)}
                  courses={courses}
                  targetHours={targetHours}
                  priority={priority}
                  open={openSlots.some((s) => s.year === year && s.quarter === q)}
                  handlers={handlers}
                  exclude={items.map((i) => i.courseCode)}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function QuarterCell({
  year,
  quarter,
  items,
  courses,
  targetHours,
  priority,
  open,
  handlers,
  exclude,
}: {
  year: number;
  quarter: Quarter;
  items: PlanItem[];
  courses: Record<string, Course>;
  targetHours: number;
  priority: string[];
  open: boolean;
  handlers: GridHandlers;
  exclude: string[];
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `${year}-${quarter}`, disabled: !open });
  const [adding, setAdding] = useState(false);
  const hours = items.reduce((a, i) => a + (courses[i.courseCode]?.hrsWeek ?? 0), 0);
  const units = items.reduce((a, i) => a + (i.units ?? (courses[i.courseCode] ? typicalUnits(courses[i.courseCode]) : 0)), 0);
  return (
    <div
      ref={setNodeRef}
      className={`flex min-h-[150px] flex-col rounded-2xl border-2 p-2 transition-colors ${isOver ? "border-accent bg-[#f3eeff]" : open ? "border-dashed border-[#e4dcf2] bg-[#fdfbff]" : "border-transparent bg-[#f7f4fa]"}`}
    >
      <div className="mb-1.5 flex items-center justify-between px-0.5 text-xs font-extrabold text-muted">
        <span>
          {QUARTER_EMOJI[quarter]} {QUARTER_NAMES[quarter]}
        </span>
        {!open && <span className="text-[10px]">past</span>}
      </div>
      <div className="flex flex-1 flex-col gap-1.5">
        {items.map((i) => (
          <CourseCard
            key={i.id}
            item={i}
            course={courses[i.courseCode]}
            priority={priority.includes(i.courseCode)}
            onHover={handlers.onHover}
            onLeave={handlers.onLeave}
            onClick={handlers.onClick}
          />
        ))}
        {open && !adding && (
          <button onClick={() => setAdding(true)} className="rounded-xl py-1 text-xs font-bold text-muted opacity-60 hover:bg-white hover:opacity-100">
            + add course
          </button>
        )}
        {adding && (
          <div className="pop">
            <CourseSearch
              placeholder="Add a course…"
              exclude={exclude}
              onPick={(c) => {
                handlers.onAdd(c.code, year, quarter);
                setAdding(false);
              }}
            />
            <button className="mt-1 text-[11px] font-bold text-muted" onClick={() => setAdding(false)}>
              cancel
            </button>
          </div>
        )}
      </div>
      {(items.length > 0 || open) && (
        <div className="mt-2">
          <WorkloadBar hours={hours} target={targetHours} units={units} />
        </div>
      )}
    </div>
  );
}

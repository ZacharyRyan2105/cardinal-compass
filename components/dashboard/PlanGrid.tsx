"use client";

import { useDroppable } from "@dnd-kit/core";
import { useState } from "react";
import CourseSearch from "../CourseSearch";
import { PlusIcon } from "../Icons";
import type { CourseState } from "@/lib/progress";
import CourseCard from "./CourseCard";
import { repeatable } from "@/lib/repeatable";
import WorkloadBar from "./WorkloadBar";
import { typicalUnits } from "@/lib/hours";
import { QUARTER_NAMES, YEAR_NAMES, type Course, type PlanItem, type Quarter } from "@/lib/types";

export interface GridHandlers {
  onHover: (code: string, el: HTMLElement, itemId?: string) => void;
  onLeave: () => void;
  onClick: (code: string, el: HTMLElement, itemId?: string) => void;
  onAdd: (code: string, year: number, quarter: Quarter) => void;
}

export default function PlanGrid({
  items,
  courses,
  years,
  quarters,
  targetHours,
  priority,
  openSlots,
  handlers,
  states,
  itemStates = {},
  warnings = {},
}: {
  states: Record<string, CourseState>;
  itemStates?: Record<string, CourseState>;
  warnings?: Record<string, string>;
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
    <div className="space-y-2">
      {Array.from({ length: years }, (_, y) => y + 1).map((year) => {
        const yearItems = items.filter((i) => i.year === year);
        const units = yearItems.reduce((a, i) => a + (i.units ?? (courses[i.courseCode] ? typicalUnits(courses[i.courseCode]) : 0)), 0);
        return (
          <div key={year} className="card p-2.5">
            <div className="mb-1.5 flex items-baseline gap-2 px-0.5">
              <h3 className="text-sm font-semibold">
                Year {year} <span className="font-normal text-muted">· {YEAR_NAMES[year - 1]}</span>
              </h3>
              <span className="text-xs text-muted">{units} units</span>
            </div>
            {/* one quarter per row on phones, side by side from sm up */}
            <div className="grid grid-cols-1 gap-2 sm:[grid-template-columns:repeat(var(--qcols),minmax(0,1fr))]" style={{ "--qcols": quarters.length } as React.CSSProperties}>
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
                  states={states}
                  itemStates={itemStates}
                  warnings={warnings}
                  // repeatable courses (ATHLETIC 10) stay addable in quarters that don't have them yet
                  exclude={items.filter((i) => !repeatable(i.courseCode) || (i.year === year && i.quarter === q)).map((i) => i.courseCode)}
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
  states,
  itemStates = {},
  warnings = {},
}: {
  states: Record<string, CourseState>;
  itemStates?: Record<string, CourseState>;
  warnings?: Record<string, string>;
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
      id={`q-${year}-${quarter}`}
      className={`group flex min-h-[112px] scroll-mt-24 flex-col rounded-lg border p-1.5 transition-colors ${isOver ? "border-accent bg-accent-soft" : open ? "border-line bg-surface" : "border-transparent bg-surface-2"}`}
    >
      <div className="mb-1 flex flex-wrap items-center justify-between gap-x-1 px-0.5 text-[11px] font-medium text-muted">
        <span>{QUARTER_NAMES[quarter]}</span>
        {items.some((i) => (itemStates[i.id] ?? states[i.courseCode]) === "inProgress") ? (
          <span className="font-medium text-accent-text">In progress</span>
        ) : (
          !open && items.length > 0 && <span>Completed</span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1">
        {items.map((i) => (
          <CourseCard
            key={i.id}
            item={i}
            course={courses[i.courseCode]}
            priority={priority.includes(i.courseCode)}
            state={itemStates[i.id] ?? states[i.courseCode] ?? "planned"}
            warning={warnings[i.courseCode]}
            onHover={handlers.onHover}
            onLeave={handlers.onLeave}
            onClick={handlers.onClick}
          />
        ))}
        {open && !adding && (
          <button onClick={() => setAdding(true)} className="flex items-center justify-center gap-1 rounded-md py-0.5 text-[11px] text-muted opacity-0 transition-opacity hover:bg-surface-2 group-hover:opacity-100 focus:opacity-100">
            <PlusIcon className="h-3 w-3" /> Add course
          </button>
        )}
        {adding && (
          <div className="fade-in">
            <CourseSearch
              placeholder="Add a course…"
              exclude={exclude}
              onPick={(c) => {
                handlers.onAdd(c.code, year, quarter);
                setAdding(false);
              }}
            />
            <button className="mt-1 text-[11px] text-muted hover:text-foreground" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        )}
      </div>
      {(items.length > 0 || open) && (
        <div className="mt-1.5 px-0.5">
          <WorkloadBar hours={hours} target={targetHours} units={units} past={!open && !items.some((i) => (itemStates[i.id] ?? states[i.courseCode]) === "inProgress")} />
        </div>
      )}
    </div>
  );
}

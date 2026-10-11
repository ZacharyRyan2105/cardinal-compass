"use client";

import { useDraggable } from "@dnd-kit/core";
import { deptStyle, subjectOf } from "@/lib/colors";
import type { Course, PlanItem } from "@/lib/types";
import { typicalUnits } from "@/lib/hours";
import Difficulty from "./Difficulty";

export default function CourseCard({
  item,
  course,
  priority,
  onHover,
  onLeave,
  onClick,
}: {
  item: PlanItem;
  course?: Course;
  priority: boolean;
  onHover: (code: string, el: HTMLElement) => void;
  onLeave: () => void;
  onClick: (code: string, el: HTMLElement) => void;
}) {
  const taken = item.status === "taken";
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: item.courseCode, disabled: taken });
  const st = deptStyle(subjectOf(item.courseCode));
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined;
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onMouseEnter={(e) => onHover(item.courseCode, e.currentTarget)}
      onMouseLeave={onLeave}
      onClick={(e) => onClick(item.courseCode, e.currentTarget)}
      className={`group relative select-none rounded-2xl border-2 px-2.5 py-1.5 transition-shadow ${taken ? "opacity-70" : "cursor-grab hover:shadow-md active:cursor-grabbing"} ${isDragging ? "z-50 shadow-xl" : ""}`}
      style={{ background: st.bg, borderColor: st.border, color: st.text, ...style }}
    >
      <div className="flex items-center gap-1 text-[13px] font-extrabold leading-tight">
        <span>{st.emoji}</span>
        <span>{item.courseCode}</span>
        {priority && <span title="Must-take">⭐</span>}
        {taken && <span className="ml-auto text-[10px]" title="Taken">✅</span>}
      </div>
      <div className="truncate text-[11.5px] font-semibold text-foreground/80">{course?.title ?? "Unknown course"}</div>
      {course && (
        <div className="mt-0.5 flex items-center gap-2 text-[10.5px] font-bold opacity-80">
          <span>{course.hrsWeek}h</span>
          <span>{item.units ?? typicalUnits(course)}u</span>
          <Difficulty value={course.difficulty} size={5} />
        </div>
      )}
    </div>
  );
}

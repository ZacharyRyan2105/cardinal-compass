"use client";

import { useDraggable } from "@dnd-kit/core";
import { deptVars, subjectOf } from "@/lib/colors";
import { typicalUnits } from "@/lib/hours";
import type { Course, PlanItem } from "@/lib/types";
import type { CourseState } from "@/lib/progress";
import { StarIcon } from "../Icons";
import { STATE_CLASS, STATE_LABEL, StateIcon } from "../Progress";

export default function CourseCard({
  item,
  course,
  priority,
  state,
  warning,
  onHover,
  onLeave,
  onClick,
}: {
  item: PlanItem;
  course?: Course;
  priority: boolean;
  state: CourseState;
  /** e.g. a COLLEGE course placed after sophomore year */
  warning?: string;
  onHover: (code: string, el: HTMLElement, itemId?: string) => void;
  onLeave: () => void;
  onClick: (code: string, el: HTMLElement, itemId?: string) => void;
}) {
  const taken = item.status === "taken";
  // added by the planner or assistant, not placed by the student (only meaningful for upcoming quarters)
  const suggested = item.status === "planned" && state === "planned";
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: item.id, disabled: taken });
  const style = { ...deptVars(subjectOf(item.courseCode)), ...(transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : {}) };
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onMouseEnter={(e) => onHover(item.courseCode, e.currentTarget, item.id)}
      onMouseLeave={onLeave}
      onClick={(e) => onClick(item.courseCode, e.currentTarget, item.id)}
      className={`dept select-none rounded-md px-2 py-1 transition-shadow ${STATE_CLASS[state]} ${suggested ? "suggested" : ""} ${taken ? "" : "cursor-grab hover:shadow-sm active:cursor-grabbing"} ${isDragging ? "z-50 shadow-lg" : ""}`}
      style={style}
      aria-label={`${item.courseCode}, ${STATE_LABEL[state]}`}
    >
      <div className="flex items-center gap-1 text-[12px] font-semibold leading-tight">
        <span className="dept-code">{item.courseCode}</span>
        {priority && (
          <span title="Saved course" aria-label="Saved course">
            <StarIcon filled className="h-3 w-3 text-warn" />
          </span>
        )}
        <span className="ml-auto flex items-center gap-1 text-[10.5px] font-normal text-muted">
          {state !== "completed" && course && (
            <span title="Hours per week · units">
              {course.hrsWeek} hrs · {item.units ?? typicalUnits(course)} units
            </span>
          )}
          <StateIcon state={state} />
        </span>
      </div>
      <div className="truncate text-[11px] text-muted">{course?.title ?? "Unknown course"}</div>
      {suggested && <div className="text-[10.5px] text-muted">Suggested</div>}
      {warning && (
        <div className="truncate text-[10.5px] text-warn" title={warning}>
          Meant for frosh/soph year
        </div>
      )}
    </div>
  );
}

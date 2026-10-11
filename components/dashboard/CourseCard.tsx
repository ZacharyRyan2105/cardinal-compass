"use client";

import { useDraggable } from "@dnd-kit/core";
import { deptVars, subjectOf } from "@/lib/colors";
import { typicalUnits } from "@/lib/hours";
import type { Course, PlanItem } from "@/lib/types";
import { CheckIcon, StarIcon } from "../Icons";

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
  const style = { ...deptVars(subjectOf(item.courseCode)), ...(transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : {}) };
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onMouseEnter={(e) => onHover(item.courseCode, e.currentTarget)}
      onMouseLeave={onLeave}
      onClick={(e) => onClick(item.courseCode, e.currentTarget)}
      className={`dept select-none rounded-md px-2 py-1 transition-shadow ${taken ? "opacity-65" : "cursor-grab hover:shadow-sm active:cursor-grabbing"} ${isDragging ? "z-50 shadow-lg" : ""}`}
      style={style}
    >
      <div className="flex items-center gap-1 text-[12px] font-semibold leading-tight">
        <span className="dept-code">{item.courseCode}</span>
        {priority && <StarIcon filled className="h-3 w-3 text-warn" />}
        {taken && <CheckIcon className="ml-auto h-3 w-3 text-ok" />}
        {!taken && course && <span className="ml-auto text-[10.5px] font-normal text-muted">{course.hrsWeek}h · {item.units ?? typicalUnits(course)}u</span>}
      </div>
      <div className="truncate text-[11px] text-muted">{course?.title ?? "Unknown course"}</div>
    </div>
  );
}

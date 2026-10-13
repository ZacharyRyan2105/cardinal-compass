"use client";

import { useEffect, useMemo, useState } from "react";
import AddCourseButton from "./AddCourseButton";
import { StarIcon } from "./Icons";
import { deptVars, subjectOf } from "@/lib/colors";
import type { BrowseCourse, BrowseProfessor, Department } from "@/lib/browse";

type Mode = "courses" | "professors";

const unitsText = (c: BrowseCourse) => `${c.unitsMin === c.unitsMax ? c.unitsMax : `${c.unitsMin}–${c.unitsMax}`} units`;
const lastName = (n: string) => n.trim().split(/\s+/).pop() ?? n;

/**
 * Browse courses / Browse professors. Top to bottom: search, your saved items, and every department A-Z
 * (with a filter box). Opening a department lists its courses or professors alphabetically, with a toggle
 * to switch between the two. Saved courses are the profile's saved-course list (the planner schedules
 * them); saved professors make the planner favor their classes.
 */
export default function BrowseClient({
  mode,
  departments,
  savedCourses: initialSavedCourses,
  savedProfessors: initialSavedProfs,
  planStatus,
  upcomingTeachers = [],
}: {
  mode: Mode;
  departments: Department[];
  savedCourses: BrowseCourse[];
  savedProfessors: BrowseProfessor[];
  /** course code -> where it is in the plan ("Completed", "In progress", "Planned · Junior Autumn") */
  planStatus: Record<string, string>;
  /** professors page: who teaches the student's upcoming classes */
  upcomingTeachers?: BrowseProfessor[];
}) {
  const [savedCourses, setSavedCourses] = useState(initialSavedCourses);
  const [savedProfs, setSavedProfs] = useState(initialSavedProfs);
  const [q, setQ] = useState("");
  const [courseResults, setCourseResults] = useState<BrowseCourse[]>([]);
  const [profResults, setProfResults] = useState<BrowseProfessor[]>([]);
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [deptData, setDeptData] = useState<{ courses: BrowseCourse[]; professors: BrowseProfessor[] } | null>(null);
  const [view, setView] = useState<Mode>(mode);
  const [error, setError] = useState("");

  const savedCourseCodes = useMemo(() => new Set(savedCourses.map((c) => c.code)), [savedCourses]);
  const savedProfNames = useMemo(() => new Set(savedProfs.map((p) => p.name)), [savedProfs]);

  useEffect(() => {
    if (!q.trim()) return;
    const t = setTimeout(async () => {
      if (mode === "courses") setCourseResults((await (await fetch(`/api/courses/search?q=${encodeURIComponent(q)}`)).json()).courses ?? []);
      else setProfResults((await (await fetch(`/api/professors?q=${encodeURIComponent(q)}`)).json()).professors ?? []);
    }, 200);
    return () => clearTimeout(t);
  }, [q, mode]);

  // Each browse step (department list -> a department -> courses/professors) is a browser history entry,
  // so the back arrow and the browser's back button step back through them, and reloads keep your place.
  async function show(code: string | null, v: Mode) {
    setOpen(code);
    setView(v);
    if (!code) return;
    setDeptData(null);
    const res = await fetch(`/api/browse?dept=${encodeURIComponent(code)}`);
    if (res.ok) setDeptData(await res.json());
  }
  const [steps, setSteps] = useState(0); // browse steps pushed in this visit (so Back never leaves the site)
  function go(code: string | null, v: Mode) {
    setSteps((n) => n + 1);
    const url = code ? `?dept=${encodeURIComponent(code)}${v !== mode ? `&view=${v}` : ""}` : window.location.pathname;
    window.history.pushState({ dept: code, view: v }, "", url);
    show(code, v);
  }
  const openDept = (code: string) => go(code, mode);
  useEffect(() => {
    const fromUrl = (e?: PopStateEvent) => {
      if (e) setSteps((n) => Math.max(0, n - 1));
      const sp = new URLSearchParams(window.location.search);
      const v = sp.get("view") === "professors" ? "professors" : sp.get("view") === "courses" ? "courses" : mode;
      show(sp.get("dept"), v);
    };
    if (new URLSearchParams(window.location.search).get("dept")) fromUrl();
    const onPop = (e: PopStateEvent) => fromUrl(e);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function toggleCourse(c: BrowseCourse) {
    const on = !savedCourseCodes.has(c.code);
    const res = await fetch("/api/courses/saved", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: c.code, saved: on }) });
    const data = await res.json();
    if (!res.ok) return setError(data.error ?? "Couldn't save that course");
    setError("");
    setSavedCourses(on ? [...savedCourses, c] : savedCourses.filter((x) => x.code !== c.code));
  }
  async function toggleProf(p: BrowseProfessor) {
    const on = !savedProfNames.has(p.name);
    await fetch("/api/professors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: p.name, starred: on }) });
    setSavedProfs(on ? [...savedProfs, p] : savedProfs.filter((x) => x.name !== p.name));
  }

  const isCourses = mode === "courses";
  const shownDepts = departments.filter((d) => {
    const f = filter.trim().toLowerCase();
    return !f || d.code.toLowerCase().includes(f) || d.name.toLowerCase().includes(f);
  });
  const openInfo = departments.find((d) => d.code === open);

  const courseRow = (c: BrowseCourse) => (
    <CourseRow key={c.code} c={c} saved={savedCourseCodes.has(c.code)} onToggle={() => toggleCourse(c)} status={planStatus[c.code]} />
  );
  const profRow = (p: BrowseProfessor) => <ProfRow key={p.name} p={p} saved={savedProfNames.has(p.name)} onToggle={() => toggleProf(p)} planStatus={planStatus} />;

  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 px-4 py-6">
      {open && (
        <button className="btn btn-ghost btn-sm -mb-2" onClick={() => (steps > 0 ? window.history.back() : go(null, mode))} aria-label="Back">
          ← Back
        </button>
      )}
      <section className="card p-5">
        <h1 className="text-2xl font-semibold tracking-tight">{isCourses ? "Browse Courses" : "Browse Professors"}</h1>
        <p className="mt-1 text-sm text-muted">
          {isCourses
            ? "Search Stanford courses or browse by department. Save the ones you want, and we'll put them in your plan."
            : "Search professors or browse by department. Star the ones you like, and we'll favor their classes in your plan."}
        </p>
        <input
          className="input mt-4"
          placeholder={isCourses ? "Search a course, topic, or professor (e.g. CS 106A, statistics)" : "Search a professor or course (e.g. Makler, ECON 50)"}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {q.trim() && (
          <div className="mt-3 divide-y divide-line rounded-md border border-line">
            {isCourses ? courseResults.map(courseRow) : profResults.map(profRow)}
            {(isCourses ? courseResults : profResults).length === 0 && <p className="p-3 text-sm text-muted">No matches.</p>}
          </div>
        )}
        {error && <p className="mt-2 text-sm text-bad">{error}</p>}
      </section>

      <section className="card p-5">
        <h2 className="font-semibold">
          {isCourses ? "Saved Courses" : "Saved Professors"} ({isCourses ? savedCourses.length : savedProfs.length})
        </h2>
        {isCourses ? (
          savedCourses.length ? (
            <div className="mt-2 divide-y divide-line">{[...savedCourses].sort((a, b) => a.code.localeCompare(b.code)).map(courseRow)}</div>
          ) : (
            <p className="mt-2 text-sm text-muted">Star a course below and it appears here. Saved courses go into your plan when it&apos;s built.</p>
          )
        ) : savedProfs.length ? (
          <div className="mt-2 divide-y divide-line">{[...savedProfs].sort((a, b) => lastName(a.name).localeCompare(lastName(b.name))).map(profRow)}</div>
        ) : (
          <p className="mt-2 text-sm text-muted">Star a professor below, or from a course&apos;s details on your plan.</p>
        )}
      </section>

      {!isCourses && upcomingTeachers.length > 0 && <UpcomingTeachers list={upcomingTeachers} saved={savedProfNames} onToggle={toggleProf} />}

      <section className="card p-5">
        {!open ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Browse by Department</h2>
              <input className="input w-56 py-1.5 text-sm" placeholder="Filter departments" value={filter} onChange={(e) => setFilter(e.target.value)} />
            </div>
            <div className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {shownDepts.map((d) => (
                <button key={d.code} onClick={() => openDept(d.code)} className="min-w-0 rounded-md border border-line bg-surface px-3 py-2 text-left hover:bg-surface-2">
                  <div className="text-sm font-medium">{d.code}</div>
                  <div className="truncate text-xs text-muted">
                    {d.name} · {isCourses ? `${d.courses} courses` : `${d.professors} professors`}
                  </div>
                </button>
              ))}
              {shownDepts.length === 0 && <p className="text-sm text-muted">No departments match.</p>}
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <button className="btn btn-ghost btn-sm" onClick={() => go(null, mode)}>
                ← All Departments
              </button>
              <h2 className="font-semibold">
                {open} <span className="font-normal text-muted">· {openInfo?.name}</span>
              </h2>
              <div className="ml-auto inline-flex overflow-hidden rounded-md border border-line text-xs">
                {(["courses", "professors"] as Mode[]).map((m) => (
                  <button key={m} onClick={() => m !== view && go(open, m)} className={`px-3 py-1.5 ${view === m ? "bg-surface-2 font-medium" : "text-muted hover:text-foreground"}`}>
                    {m === "courses" ? `Courses (${openInfo?.courses ?? 0})` : `Professors (${openInfo?.professors ?? 0})`}
                  </button>
                ))}
              </div>
            </div>
            {!deptData ? (
              <p className="mt-3 text-sm text-muted animate-pulse">Loading…</p>
            ) : (
              <div className="mt-2 divide-y divide-line">
                {view === "courses" ? deptData.courses.map(courseRow) : deptData.professors.map(profRow)}
                {(view === "courses" ? deptData.courses : deptData.professors).length === 0 && <p className="py-3 text-sm text-muted">Nothing listed this year.</p>}
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}

function StarButton({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button onClick={onClick} className={`shrink-0 ${on ? "text-warn" : "text-muted hover:text-foreground"}`} aria-label={on ? `Unsave ${label}` : `Save ${label}`} title={on ? "Saved" : "Save"}>
      <StarIcon filled={on} />
    </button>
  );
}

function CourseRow({ c, saved, onToggle, status }: { c: BrowseCourse; saved: boolean; onToggle: () => void; status?: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="py-2">
      {/* on phones the plan status / add button wraps onto its own line so the title stays readable */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <StarButton on={saved} onClick={onToggle} label={c.code} />
        <button className="flex min-w-0 flex-1 basis-56 items-center gap-2 text-left" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
          <span className="dept-code w-20 shrink-0 font-semibold sm:w-24" style={deptVars(subjectOf(c.code))}>
            {c.code}
          </span>
          <span className="min-w-0 flex-1 truncate">{c.title}</span>
          <span className={`hidden shrink-0 text-xs sm:inline ${c.offeredNote ? "text-warn" : "text-muted"}`}>
            {c.offeredNote ?? `${c.hrsWeek} hrs/week · ${unitsText(c)} · ${c.terms.join("/")}`}
          </span>
        </button>
        <span className="ml-7 shrink-0 sm:ml-0">{status ? <span className="chip">{status}</span> : !c.offeredNote && <AddCourseButton code={c.code} label="Add to plan" />}</span>
      </div>
      {expanded && (
        <div className="ml-7 mt-1.5 space-y-1 text-xs text-muted">
          <p className="sm:hidden">{c.offeredNote ?? `${c.hrsWeek} hrs/week · ${unitsText(c)} · ${c.terms.join("/")}`}</p>
          {c.description && <p className="leading-relaxed">{c.description}</p>}
          {c.instructors.length > 0 && <p>Taught by {c.instructors.join(", ")}</p>}
          {c.ways.length > 0 && <p>Counts for {c.ways.join(", ")}</p>}
          {c.prereqs.length > 0 && <p>Prerequisites: {c.prereqs.join(", ")}</p>}
        </div>
      )}
    </div>
  );
}

function ProfRow({ p, saved, onToggle, planStatus }: { p: BrowseProfessor; saved: boolean; onToggle: () => void; planStatus: Record<string, string> }) {
  return (
    <div className="flex items-start gap-2 py-2 text-sm">
      <StarButton on={saved} onClick={onToggle} label={p.name} />
      <div className="min-w-0 flex-1">
        <div className="font-medium">{p.name}</div>
        <div className="text-xs text-muted">
          {p.courses.slice(0, 6).map((c, i) => (
            <span key={c.code}>
              {i > 0 && ", "}
              <span className={planStatus[c.code] ? "font-medium text-foreground" : ""} title={c.title}>
                {c.code}
              </span>
            </span>
          ))}
          {p.courses.length > 6 && ` +${p.courses.length - 6} more`}
        </div>
      </div>
    </div>
  );
}

function UpcomingTeachers({ list, saved, onToggle }: { list: BrowseProfessor[]; saved: Set<string>; onToggle: (p: BrowseProfessor) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 8);
  return (
    <section className="card p-5">
      <h2 className="font-semibold">Teaching Your Upcoming Classes</h2>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {shown.map((p) => {
          const on = saved.has(p.name);
          return (
            <button
              key={p.name}
              onClick={() => onToggle(p)}
              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs ${on ? "border-warn/40 bg-warn-soft text-warn" : "border-line hover:bg-surface-2"}`}
            >
              <StarIcon filled={on} className="h-3 w-3" /> {p.name} <span className="text-muted">· {p.courses.map((c) => c.code).join(", ")}</span>
            </button>
          );
        })}
      </div>
      {list.length > 8 && (
        <button className="mt-2 text-xs font-medium text-accent-text hover:underline" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${list.length}`}
        </button>
      )}
    </section>
  );
}

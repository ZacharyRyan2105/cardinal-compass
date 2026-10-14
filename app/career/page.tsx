import AppNav from "@/components/AppNav";
import AddCourseButton from "@/components/AddCourseButton";
import { requireOnboardedProfile } from "@/lib/auth";
import { careerPageData } from "@/lib/careerFit";
import { deptVars, subjectOf } from "@/lib/colors";
import { CheckIcon, CircleIcon } from "@/components/Icons";
import { STATE_CLASS, StateIcon, StateLegend } from "@/components/Progress";
import { courseStates } from "@/lib/progress";
import { getPlan } from "@/lib/db";
import { QUARTER_NAMES, YEAR_NAMES } from "@/lib/types";
import { currentQuarter, slotIndex } from "@/lib/planner";
import { titleCase } from "@/lib/text";

const RECRUITING = [
  { when: "Frosh Spring", year: 1, quarter: "Spr", what: "Early-insight programs (Google STEP, bank diversity programs)" },
  { when: "Sophomore Spring", year: 2, quarter: "Spr", what: "Investment banking junior-summer recruiting starts" },
  { when: "Junior Fall", year: 3, quarter: "Aut", what: "Peak internship recruiting: tech, consulting, quant, PM" },
  { when: "Junior Winter", year: 3, quarter: "Win", what: "Consulting & research internships, summer research programs" },
  { when: "Senior Fall", year: 4, quarter: "Aut", what: "Full-time recruiting & return offers" },
] as const;

export default async function CareerPage() {
  const profile = await requireOnboardedProfile();
  const items = await getPlan(profile.userId);
  const d = careerPageData(profile, items);
  const states = courseStates(profile, items);
  const fit = d.fit;

  return (
    <div className="flex flex-1 flex-col">
      <AppNav />
      <main className="mx-auto w-full max-w-6xl space-y-4 px-4 py-6">
        {!fit ? (
          <div className="card p-6 text-sm">Choose a target career in your profile to see career fit.</div>
        ) : (
          <>
            <section className="card flex flex-wrap items-center gap-6 p-5">
              <div className="flex-1">
                <p className="label">Target Career</p>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight">{fit.career.title}</h1>
                <p className="mt-1 text-sm text-muted">
                  {fit.career.industry} · a common path for {d.major?.name} majors
                </p>
              </div>
              <div className="w-56">
                <div className="flex justify-between text-sm">
                  <span className="font-medium">Key Skills You&apos;ll Cover</span>
                  <span className="font-semibold">{Math.round(fit.coverage * 100)}%</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${fit.coverage * 100}%` }} />
                </div>
              </div>
            </section>

            <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <section className="card p-5">
                <h2 className="font-semibold">Skills Employers Want</h2>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted">And the classes in your plan that teach them.</p>
                  <StateLegend />
                </div>
                <ul className="divide-y divide-line rounded-md border border-line">
                  {fit.skills.map((s) => (
                    <li key={titleCase(s.skill)} className="p-3">
                      <div className="flex items-center gap-2 text-sm font-medium">
                        {s.courses.length ? <CheckIcon className="h-3.5 w-3.5 text-ok" /> : <CircleIcon className="h-3.5 w-3.5 text-muted" />}
                        {titleCase(s.skill)}
                      </div>
                      {s.courses.length > 0 && (
                        <div className="ml-5.5 mt-1 flex flex-wrap gap-1 pl-0.5">
                          {s.courses.map((c) => (
                            <span
                              key={c.code}
                              className={`dept inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs ${STATE_CLASS[states[c.code] ?? "planned"]}`}
                              style={deptVars(subjectOf(c.code))}
                              title={c.title}
                            >
                              <span className="dept-code font-semibold">{c.code}</span>
                              <span className="text-muted">
                                {states[c.code] === "completed" ? "completed" : states[c.code] === "inProgress" ? "in progress" : YEAR_NAMES[c.year - 1]}
                              </span>
                              <StateIcon state={states[c.code] ?? "planned"} className="h-2.5 w-2.5" />
                            </span>
                          ))}
                        </div>
                      )}
                      {s.courses.length === 0 && s.suggestions.length === 0 && <div className="ml-5.5 mt-1 pl-0.5 text-[11px] text-muted">Not yet covered by your plan.</div>}
                      {s.suggestions.length > 0 && (
                        <div className="ml-5.5 mt-1.5 space-y-1 pl-0.5">
                          <div className="text-[11px] text-muted">Not yet covered. Classes that build this skill:</div>
                          {s.suggestions.map((c) => (
                            <div key={c.code} className="flex items-center gap-2 text-sm">
                              <span className="font-medium">{c.code}</span>
                              <span className="truncate text-muted">{c.title}</span>
                              <span className="text-xs text-muted">{c.hrsWeek}h</span>
                              <AddCourseButton code={c.code} />
                            </div>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </section>

              <div className="space-y-4">
                <section className="card p-5">
                  <h2 className="font-semibold">Internship Timing</h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{fit.career.timing}</p>
                  <p className="mt-3 text-xs text-muted">
                    You are here: <span className="font-medium text-foreground">{YEAR_NAMES[profile.classYear - 1]} {QUARTER_NAMES[currentQuarter()]}</span>
                  </p>
                  <ol className="mt-2 space-y-2.5 border-l border-line pl-4">
                    {RECRUITING.map((r) => {
                      const past = slotIndex(r) < slotIndex({ year: profile.classYear, quarter: currentQuarter() });
                      const next = !past && RECRUITING.find((x) => slotIndex(x) >= slotIndex({ year: profile.classYear, quarter: currentQuarter() }))?.when === r.when;
                      return (
                        <li key={r.when} className={`relative text-sm ${past ? "opacity-50" : ""}`}>
                          <span className={`absolute -left-[21px] top-1.5 h-2 w-2 rounded-full ${past ? "bg-muted" : "bg-accent"}`} />
                          <span className="font-medium">{r.when}:</span> <span className="text-muted">{r.what}</span>
                          {next && <span className="ml-1.5 rounded bg-accent-soft px-1.5 py-0.5 text-[11px] font-medium text-accent-text">Next</span>}
                        </li>
                      );
                    })}
                  </ol>
                </section>

                <section className="card p-5">
                  <h2 className="font-semibold">Core Courses for This Path</h2>
                  <ul className="mt-2 divide-y divide-line">
                    {d.keyCourses.map((k) => (
                      <li key={k.code} className={`flex items-center gap-2 py-1.5 text-sm ${k.item && states[k.code] === "completed" ? "opacity-55" : ""}`}>
                        <span className="w-20 shrink-0 font-medium">{k.code}</span>
                        <span className="flex-1 truncate text-muted">{k.title}</span>
                        {k.item ? (
                          <span className="inline-flex items-center gap-1 text-xs text-muted">
                            {states[k.code] === "completed" ? "Completed" : states[k.code] === "inProgress" ? "In progress" : `${YEAR_NAMES[k.item.year - 1]} ${QUARTER_NAMES[k.item.quarter]}`}
                            <StateIcon state={states[k.code] ?? "planned"} />
                          </span>
                        ) : (
                          <AddCourseButton code={k.code} />
                        )}
                      </li>
                    ))}
                  </ul>
                </section>

                {d.others.length > 0 && (
                  <section className="card p-5">
                    <h2 className="font-semibold">Fit With Other Careers</h2>
                    <p className="text-xs text-muted">Share of each career&apos;s key skills your plan covers.</p>
                    <div className="mt-3 space-y-2.5">
                      {d.others.slice(0, 10).map((o) => (
                        <div key={o.id}>
                          <div className="flex justify-between text-sm">
                            <span>{o.title}</span>
                            <span className="text-muted">{Math.round(o.coverage * 100)}%</span>
                          </div>
                          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
                            <div className="h-full rounded-full bg-foreground/40" style={{ width: `${o.coverage * 100}%` }} />
                          </div>
                        </div>
                      ))}
                      {d.others.length > 10 && (
                        <details className="group">
                          <summary className="cursor-pointer list-none text-xs font-medium text-accent-text hover:underline">
                            <span className="group-open:hidden">Show all {d.others.length}</span>
                            <span className="hidden group-open:inline">Show fewer</span>
                          </summary>
                          <div className="mt-2.5 space-y-2.5">
                            {d.others.slice(10).map((o) => (
                        <div key={o.id}>
                          <div className="flex justify-between text-sm">
                            <span>{o.title}</span>
                            <span className="text-muted">{Math.round(o.coverage * 100)}%</span>
                          </div>
                          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
                            <div className="h-full rounded-full bg-foreground/40" style={{ width: `${o.coverage * 100}%` }} />
                          </div>
                        </div>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                  </section>
                )}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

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

const RECRUITING = [
  { when: "Frosh spring", what: "Early-insight programs (Google STEP, bank diversity programs)" },
  { when: "Sophomore spring", what: "Investment banking junior-summer recruiting starts" },
  { when: "Junior fall", what: "Peak internship recruiting: tech, consulting, quant, PM" },
  { when: "Junior winter", what: "Consulting & research internships, summer research programs" },
  { when: "Senior fall", what: "Full-time recruiting & return offers" },
];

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
                <p className="label">Target career</p>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight">{fit.career.title}</h1>
                <p className="mt-1 text-sm text-muted">
                  O*NET SOC {fit.career.soc} · {fit.career.industry} · matched from {d.major?.name} (CIP {d.cip}) via the NCES CIP–SOC crosswalk
                </p>
              </div>
              <div className="w-56">
                <div className="flex justify-between text-sm">
                  <span className="font-medium">Key skills covered</span>
                  <span className="font-semibold">{Math.round(fit.coverage * 100)}%</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${fit.coverage * 100}%` }} />
                </div>
              </div>
            </section>

            <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <section className="card p-5">
                <h2 className="font-semibold">Employer skills and the courses that build them</h2>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted">Key skills from O*NET and Lightcast taxonomies, matched to the skills each course builds.</p>
                  <StateLegend />
                </div>
                <ul className="divide-y divide-line rounded-md border border-line">
                  {fit.skills.map((s) => (
                    <li key={s.skill} className="p-3">
                      <div className="flex items-center gap-2 text-sm font-medium">
                        {s.courses.length ? <CheckIcon className="h-3.5 w-3.5 text-ok" /> : <CircleIcon className="h-3.5 w-3.5 text-muted" />}
                        {s.skill}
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
                      {s.suggestions.length > 0 && (
                        <div className="ml-5.5 mt-1.5 space-y-1 pl-0.5">
                          <div className="text-[11px] text-muted">Not yet covered. Courses that build this skill:</div>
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
                  <h2 className="font-semibold">Internship timing</h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{fit.career.timing}</p>
                  <ol className="mt-4 space-y-2.5 border-l border-line pl-4">
                    {RECRUITING.map((r) => (
                      <li key={r.when} className="relative text-sm">
                        <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-accent" />
                        <span className="font-medium">{r.when}:</span> <span className="text-muted">{r.what}</span>
                      </li>
                    ))}
                  </ol>
                </section>

                <section className="card p-5">
                  <h2 className="font-semibold">Core courses for this path</h2>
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
                    <h2 className="font-semibold">Fit with other careers</h2>
                    <div className="mt-3 space-y-2.5">
                      {d.others.map((o) => (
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

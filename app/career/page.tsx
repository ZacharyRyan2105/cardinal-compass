import NavBar from "@/components/NavBar";
import AddCourseButton from "@/components/AddCourseButton";
import { requireOnboardedProfile } from "@/lib/auth";
import { careerPageData } from "@/lib/careerFit";
import { deptStyle, subjectOf } from "@/lib/colors";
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
  const fit = d.fit;

  return (
    <div className="flex flex-1 flex-col bg-dots">
      <NavBar />
      <main className="mx-auto w-full max-w-6xl space-y-4 px-4 py-6">
        {!fit ? (
          <div className="card p-6">Pick a target career in your profile to see career fit.</div>
        ) : (
          <>
            <section className="card flex flex-wrap items-center gap-6 p-6" style={{ background: "linear-gradient(120deg,#eef4ff,#f6efff)" }}>
              <div className="flex-1">
                <div className="text-sm font-bold text-muted">🚀 Target career</div>
                <h1 className="font-display text-3xl font-semibold">{fit.career.title}</h1>
                <p className="mt-1 text-sm text-muted">
                  O*NET SOC {fit.career.soc} · {fit.career.industry} · matched from {d.major?.name} (CIP {d.cip}) via the NCES CIP–SOC crosswalk
                </p>
              </div>
              <div className="text-center">
                <div className="relative mx-auto h-28 w-28">
                  <svg viewBox="0 0 36 36" className="h-28 w-28 -rotate-90">
                    <circle cx="18" cy="18" r="15.9" fill="none" stroke="#ece4f5" strokeWidth="3.5" />
                    <circle cx="18" cy="18" r="15.9" fill="none" stroke="#7c5cff" strokeWidth="3.5" strokeDasharray={`${fit.coverage * 100} 100`} strokeLinecap="round" />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center font-display text-2xl font-semibold">{Math.round(fit.coverage * 100)}%</div>
                </div>
                <div className="text-xs font-bold text-muted">key skills covered</div>
              </div>
            </section>

            <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <section className="card p-5">
                <h2 className="font-display text-xl font-semibold">🛠️ Skills employers want → your courses</h2>
                <p className="mb-3 text-xs text-muted">Key skills from O*NET / Lightcast-style taxonomies, matched to the skills each course builds.</p>
                <div className="space-y-2">
                  {fit.skills.map((s) => (
                    <div key={s.skill} className={`rounded-2xl border-2 p-3 ${s.courses.length ? "border-[#cdeed6] bg-[#f3fbf5]" : "border-[#ffd9b3] bg-[#fff8f0]"}`}>
                      <div className="flex items-center gap-2 font-bold">
                        <span>{s.courses.length ? "✅" : "🌱"}</span>
                        <span>{s.skill}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {s.courses.map((c) => {
                          const st = deptStyle(subjectOf(c.code));
                          return (
                            <span key={c.code} className="chip" style={{ background: st.bg, color: st.text }} title={c.title}>
                              {st.emoji} {c.code} {c.status === "taken" ? "✓" : `· ${YEAR_NAMES[c.year - 1]}`}
                            </span>
                          );
                        })}
                      </div>
                      {s.suggestions.length > 0 && (
                        <div className="mt-1.5 space-y-1">
                          <div className="text-[11px] font-bold text-muted">Gap: courses that build this skill</div>
                          {s.suggestions.map((c) => (
                            <div key={c.code} className="flex items-center gap-2 text-sm">
                              <span className="font-bold">{c.code}</span>
                              <span className="truncate text-muted">{c.title}</span>
                              <span className="text-xs text-muted">{c.hrsWeek}h</span>
                              <AddCourseButton code={c.code} />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              <div className="space-y-4">
                <section className="card p-5">
                  <h2 className="font-display text-xl font-semibold">📅 Internship timing</h2>
                  <p className="mt-2 rounded-2xl bg-[#faf7ff] p-3 text-sm">{fit.career.timing}</p>
                  <ol className="mt-3 space-y-2 border-l-4 border-[#e4dcf2] pl-4">
                    {RECRUITING.map((r) => (
                      <li key={r.when} className="relative text-sm">
                        <span className="absolute -left-[26px] top-0.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-accent" />
                        <span className="font-bold">{r.when}:</span> {r.what}
                      </li>
                    ))}
                  </ol>
                </section>

                <section className="card p-5">
                  <h2 className="font-display text-xl font-semibold">⭐ Signature courses for this path</h2>
                  <div className="mt-2 space-y-1.5">
                    {d.keyCourses.map((k) => (
                      <div key={k.code} className="flex items-center gap-2 text-sm">
                        <span>{k.item ? (k.item.status === "taken" ? "✅" : "🗓️") : "➕"}</span>
                        <span className="font-bold">{k.code}</span>
                        <span className="flex-1 truncate text-muted">{k.title}</span>
                        {k.item ? (
                          <span className="text-xs font-bold text-muted">
                            {YEAR_NAMES[k.item.year - 1]} {QUARTER_NAMES[k.item.quarter]}
                          </span>
                        ) : (
                          <AddCourseButton code={k.code} />
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                {d.others.length > 0 && (
                  <section className="card p-5">
                    <h2 className="font-display text-xl font-semibold">🔀 How your plan fits other careers</h2>
                    <div className="mt-2 space-y-2">
                      {d.others.map((o) => (
                        <div key={o.id}>
                          <div className="flex justify-between text-sm font-bold">
                            <span>{o.title}</span>
                            <span>{Math.round(o.coverage * 100)}%</span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-[#ece4f5]">
                            <div className="h-full rounded-full bg-[#9fdcb1]" style={{ width: `${o.coverage * 100}%` }} />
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

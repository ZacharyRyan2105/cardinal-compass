"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import CourseSearch from "./CourseSearch";
import { deptVars, subjectOf } from "@/lib/colors";
import { StarIcon, UploadIcon, XIcon } from "./Icons";
import { QUARTER_NAMES, YEAR_NAMES, type Quarter } from "@/lib/types";

interface CareerOpt {
  id: string;
  title: string;
  /** major id -> how well the career fits that major's courses (0-1), for sorting */
  fit?: Record<string, number>;
  industry: string;
  majors: string[];
  skills: string[];
}
interface TakenRow {
  code: string;
  title: string;
  year: number;
  quarter: Quarter;
  units?: number;
  flag?: string;
  tentative?: boolean;
}
interface UploadReview {
  format: "grid" | "list" | "ai";
  rows: TakenRow[];
  wishlist: { code: string; title: string; found: boolean }[];
  ways: { code: string; way: string; certified: boolean | null }[];
  ignored: string[];
  repeats: string[];
}
type RowState = "completed" | "inProgress" | "planned";
const Q_ORDER: Record<Quarter, number> = { Aut: 0, Win: 1, Spr: 2, Sum: 3 };
function nowQuarter(d = new Date()): Quarter {
  const m = d.getMonth();
  return m >= 8 ? "Aut" : m <= 2 ? "Win" : m <= 5 ? "Spr" : "Sum";
}
/** Same rule as lib/progress.ts: before the current quarter of your class year = completed. */
function rowState(r: { year: number; quarter: Quarter }, classYear: number): RowState {
  const at = (r.year - 1) * 4 + Q_ORDER[r.quarter];
  const now = (classYear - 1) * 4 + Q_ORDER[nowQuarter()];
  return at < now ? "completed" : at === now ? "inProgress" : "planned";
}
const STATE_TEXT: Record<RowState, string> = { completed: "Completed", inProgress: "In progress", planned: "Planned" };
const WAY_LABEL: Record<string, string> = { "way-aii": "A-II", "way-si": "SI", "way-sma": "SMA", "way-ce": "CE", "way-aqr": "AQR", "way-fr": "FR", "way-er": "ER", "way-edp": "EDP" };
export interface WizardProps {
  initial: {
    name: string;
    classYear: number;
    major: string;
    industry: string;
    career: string;
    targetHours: number;
    fiveYear: boolean;
    includeSummer: boolean;
    priorityCourses: { code: string; title: string }[];
  };
  taken: TakenRow[];
  imported: TakenRow[];
  majors: { id: string; name: string; degree: string; description: string }[];
  careers: CareerOpt[];
  industries: string[];
  isEdit: boolean;
}

const STEPS = ["About You", "Career Goals", "Courses So Far", "Saved Courses", "Review"];

export default function OnboardingWizard({ initial, taken: initialTaken, imported: initialImported, majors, careers, industries, isEdit }: WizardProps) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [f, setF] = useState(initial);
  const [taken, setTaken] = useState<TakenRow[]>(initialTaken);
  const [imported, setImported] = useState<TakenRow[]>(initialImported);
  const [sheetWays, setSheetWays] = useState<{ code: string; way: string }[]>([]);
  const [replace, setReplace] = useState(false);
  const [uploadReview, setUploadReview] = useState<UploadReview | null>(null);
  const [opt, setOpt] = useState({ planned: true, wishlist: false, ways: true, replace: true });
  const [uploadNote, setUploadNote] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [majorQuery, setMajorQuery] = useState("");

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  // careers for this major (and field, if picked), best fit with the major's courses first
  const careerOptions = careers
    .filter((c) => (!f.industry || c.industry === f.industry) && (!f.major || c.majors.includes(f.major)))
    .sort((a, b) => (b.fit?.[f.major] ?? 0) - (a.fit?.[f.major] ?? 0) || a.title.localeCompare(b.title));
  const canNext = [Boolean(f.name && f.major), Boolean(f.career), true, true, true][step];

  async function handleFile(file: File) {
    setError("");
    setBusy("Reading your spreadsheet…");
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer());
      const rows: string[][] = [];
      for (const name of wb.SheetNames) {
        rows.push(...(XLSX.utils.sheet_to_json<string[]>(wb.Sheets[name], { header: 1, raw: false, blankrows: true, defval: "" }) as string[][]));
      }
      setBusy("Reading the table…");
      const res = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows, classYear: f.classYear }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Upload failed");
      const how = { grid: "Read as a four-year grid planner", list: "Read as a course list", ai: "Read by the AI table reader" }[data.format as UploadReview["format"]];
      setUploadNote(`${how}: ${data.courses.length} courses found.${data.aiNote ? ` ${data.aiNote}` : ""}`);
      setOpt({ planned: true, wishlist: false, ways: true, replace: taken.length + imported.length > 0 });
      setUploadReview({
        format: data.format,
        rows: data.courses.map((c: { code: string; title: string; year: number; quarter: Quarter; units?: number; found: boolean; confident: boolean; tentative: boolean }) => ({
          code: c.code,
          title: c.title,
          year: c.year,
          quarter: c.quarter,
          units: c.units,
          tentative: c.tentative,
          flag: !c.found ? "Custom course" : !c.confident ? "Quarter is a guess" : c.tentative ? "Tentative" : undefined,
        })),
        wishlist: data.wishlist ?? [],
        ways: data.ways ?? [],
        ignored: data.ignored ?? [],
        repeats: data.repeats ?? [],
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  function applyUpload() {
    if (!uploadReview) return;
    const rows = uploadReview.rows;
    const done = rows.filter((r) => rowState(r, f.classYear) !== "planned").map((r) => ({ ...r, flag: undefined }));
    const future = opt.planned ? rows.filter((r) => rowState(r, f.classYear) === "planned").map((r) => ({ ...r, flag: undefined })) : [];
    if (opt.replace) {
      setTaken(done);
      setImported(future);
      setReplace(true);
    } else {
      const codes = new Set([...taken, ...imported].map((t) => t.code));
      setTaken([...taken, ...done.filter((r) => !codes.has(r.code))]);
      setImported([...imported, ...future.filter((r) => !codes.has(r.code))]);
    }
    if (opt.ways) setSheetWays(uploadReview.ways.map(({ code, way }) => ({ code, way })));
    if (opt.wishlist) {
      const have = new Set(f.priorityCourses.map((p) => p.code));
      set("priorityCourses", [...f.priorityCourses, ...uploadReview.wishlist.filter((w) => w.found && !have.has(w.code)).map((w) => ({ code: w.code, title: w.title }))]);
    }
    if (rows.some((r) => r.year === 5) && opt.planned) set("fiveYear", true);
    if (rows.some((r) => r.quarter === "Sum")) set("includeSummer", true);
    setUploadReview(null);
    setUploadNote(`Imported ${done.length} completed or in-progress and ${future.length} planned courses.`);
  }

  const saveBody = () =>
    JSON.stringify({
      profile: { ...f, priorityCourses: f.priorityCourses.map((p) => p.code) },
      taken: taken.map(({ code, year, quarter, units }) => ({ code, year, quarter, units })),
      imported: imported.map(({ code, year, quarter, units }) => ({ code, year, quarter, units })),
      ways: sheetWays,
      replace,
    });

  async function finish() {
    setError("");
    setBusy("Saving your profile…");
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: saveBody(),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Could not save");
      setBusy("Building your plan. This can take up to 30 seconds…");
      const gen = await fetch("/api/plan/generate", { method: "POST" });
      if (!gen.ok) throw new Error((await gen.json()).error ?? "Plan generation failed");
      router.push("/dashboard");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy("");
    }
  }


  const choice = (on: boolean) =>
    `rounded-md border p-3 text-left transition-colors ${on ? "border-accent bg-accent-soft" : "border-line bg-surface hover:bg-surface-2"}`;
  const pill = (on: boolean) => `btn btn-sm ${on ? "btn-primary" : "btn-ghost"}`;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <div className="mb-6">
        <p className="label">
          Step {step + 1} of {STEPS.length}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{isEdit ? "Edit Your Profile" : "Set Up Your Plan"}</h1>
        <ol className="mt-4 grid grid-cols-5 gap-2">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button onClick={() => i < step && setStep(i)} className="w-full text-left" disabled={i >= step}>
                <div className={`h-1 rounded-full ${i <= step ? "bg-accent" : "bg-line"}`} />
                <div className={`mt-1.5 hidden text-xs sm:block ${i === step ? "font-medium text-foreground" : "text-muted"}`}>{s}</div>
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="card p-6 fade-in" key={step}>
        {step === 0 && (
          <div className="space-y-6">
            <label className="block">
              <span className="text-sm font-medium">Name</span>
              <input className="input mt-1.5" value={f.name} onChange={(e) => set("name", e.target.value)} />
            </label>
            <div>
              <span className="text-sm font-medium">Class Year</span>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {YEAR_NAMES.map((y, i) => (
                  <button key={y} className={pill(f.classYear === i + 1)} onClick={() => set("classYear", i + 1)}>
                    {y}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="text-sm font-medium">Your Major <span className="font-normal text-muted">(or the one you&apos;re leaning toward)</span></span>
              {/* alphabetical, searchable, compact: the description shows only for the selected major */}
              <input className="input mt-1.5" placeholder="Search majors" value={majorQuery} onChange={(e) => setMajorQuery(e.target.value)} />
              <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {[...majors]
                  .sort((a, b) => a.name.localeCompare(b.name) || a.degree.localeCompare(b.degree))
                  .filter((m) => !majorQuery.trim() || `${m.name} ${m.degree}`.toLowerCase().includes(majorQuery.trim().toLowerCase()))
                  .map((m) => {
                    const units = m.description.match(/\((\d+) units\)/)?.[1];
                    return (
                      <button
                        key={m.id}
                        onClick={() => {
                          set("major", m.id);
                          if (f.career && !careers.find((c) => c.id === f.career)?.majors.includes(m.id)) set("career", "");
                        }}
                        className={`${choice(f.major === m.id)} py-2`}
                      >
                        <div className="flex items-baseline justify-between gap-2 text-sm font-medium">
                          <span>
                            {m.name} <span className="font-normal text-muted">{m.degree}</span>
                          </span>
                          {units && <span className="text-xs font-normal text-muted">{units} units</span>}
                        </div>
                      </button>
                    );
                  })}
              </div>
              {majors.find((m) => m.id === f.major) && (
                <p className="mt-2 text-xs text-muted">
                  <span className="font-medium text-foreground">{majors.find((m) => m.id === f.major)!.name}:</span> {majors.find((m) => m.id === f.major)!.description}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-6 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" className="accent-[var(--accent)]" checked={f.fiveYear} onChange={(e) => set("fiveYear", e.target.checked)} /> Graduate in a fifth year (5-year plan)
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" className="accent-[var(--accent)]" checked={f.includeSummer} onChange={(e) => set("includeSummer", e.target.checked)} /> Include summer quarters
              </label>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-6">
            <div>
              <span className="text-sm font-medium">Field of Interest</span> <span className="text-xs text-muted">(optional)</span>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {industries.map((ind) => (
                  <button key={ind} className={pill(f.industry === ind)} onClick={() => set("industry", f.industry === ind ? "" : ind)}>
                    {ind}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="text-sm font-medium">Target Career</span>
              <p className="text-xs text-muted">Careers that fit your major, with the skills employers look for.</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {careerOptions.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      set("career", c.id);
                      if (!f.industry) set("industry", c.industry);
                    }}
                    className={choice(f.career === c.id)}
                  >
                    <div className="text-sm font-medium">{c.title}</div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {c.skills.slice(0, 4).map((s) => (
                        <span key={s} className="chip">{s}</span>
                      ))}
                    </div>
                  </button>
                ))}
                {careerOptions.length === 0 && <p className="text-sm text-muted">No careers match this combination. Try another industry.</p>}
              </div>
            </div>
            <label className="block">
              <div className="flex justify-between text-sm">
                <span className="font-medium">Weekly Workload</span>
                <span className="text-muted">{f.targetHours} hours a week</span>
              </div>
              <p className="text-xs text-muted">Class time plus homework. 35 is light, 45 is typical, 55+ is intense.</p>
              <input type="range" min={25} max={65} step={1} value={f.targetHours} onChange={(e) => set("targetHours", Number(e.target.value))} className="mt-2 w-full accent-[var(--accent)]" />
            </label>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div className="rounded-md border border-dashed border-line bg-surface-2 p-5 text-center">
              <UploadIcon className="mx-auto h-5 w-5 text-muted" />
              <p className="mt-2 text-sm font-medium">Import a Four-Year Planner Spreadsheet</p>
              <p className="text-xs text-muted">Upload it (Excel or CSV) and we&apos;ll fill this in for you.</p>
              <div className="mt-3 flex items-center justify-center gap-3">
                <label className="btn btn-primary btn-sm">
                  Choose file
                  <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])} />
                </label>
                <a href="/sample-coursework.xlsx" className="text-xs font-medium text-accent-text hover:underline">
                  Download sample file
                </a>
              </div>
              {uploadNote && <p className="mt-3 text-xs text-muted">{uploadNote}</p>}
            </div>

            {uploadReview && <ReviewPanel review={uploadReview} setReview={setUploadReview} classYear={f.classYear} setClassYear={(y) => set("classYear", y)} opt={opt} setOpt={setOpt} onApply={applyUpload} hasExisting={taken.length + imported.length > 0} />}

            <div>
              <p className="text-sm font-medium">Add Classes One at a Time</p>
              <div className="mt-1.5">
                <CourseSearch
                  exclude={[...taken, ...imported].map((t) => t.code)}
                  onPick={(c) => setTaken([...taken, { code: c.code, title: c.title, year: f.classYear > 1 ? f.classYear - 1 : 1, quarter: c.terms[0] ?? "Aut" }])}
                />
              </div>
              <p className="mt-1 text-xs text-muted">Add classes you&apos;ve taken or are taking now, plus AP credit (e.g. MATH 19–21).</p>
            </div>
            {taken.length > 0 ? (
              <div>
                <p className="label mb-1">Completed and In Progress ({taken.length})</p>
                <CourseTable rows={taken} setRows={setTaken} yearOptions={Array.from({ length: f.classYear }, (_, i) => i + 1)} classYear={f.classYear} />
              </div>
            ) : (
              <p className="text-center text-sm text-muted">No completed courses yet. Incoming students can skip this step.</p>
            )}
            {imported.length > 0 && (
              <div>
                <p className="label mb-1">Planned From Your Sheet ({imported.length})</p>
                <p className="mb-1.5 text-xs text-muted">Kept in place when your plan is built; the planner fills in around them.</p>
                <CourseTable rows={imported} setRows={setImported} yearOptions={[1, 2, 3, 4, 5]} classYear={f.classYear} />
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div>
              <p className="text-sm font-medium">Saved Courses</p>
              <p className="text-xs text-muted">Save them here and we&apos;ll put them in your plan. You can save more anytime in Browse courses.</p>
            </div>
            <CourseSearch
              exclude={[...f.priorityCourses.map((p) => p.code), ...taken.map((t) => t.code)]}
              onPick={(c) => set("priorityCourses", [...f.priorityCourses, { code: c.code, title: c.title }])}
            />
            <div className="flex flex-wrap gap-2">
              {f.priorityCourses.map((p) => (
                <span key={p.code} className="dept inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm" style={deptVars(subjectOf(p.code))}>
                  <StarIcon filled className="h-3 w-3 text-warn" />
                  <span className="dept-code font-semibold">{p.code}</span>
                  <span className="text-muted">{p.title}</span>
                  <button className="ml-1 text-muted hover:text-foreground" onClick={() => set("priorityCourses", f.priorityCourses.filter((x) => x.code !== p.code))} aria-label={`Remove ${p.code}`}>
                    <XIcon className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
            {f.priorityCourses.length === 0 && <p className="text-xs text-muted">For example: CS 147, MS&amp;E 178, ECON 140, ME 102, HUMBIO 4B.</p>}
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <p className="text-sm text-muted">Look good? We&apos;ll build your plan from this.</p>
            <dl className="divide-y divide-line rounded-md border border-line text-sm">
              <Summary k="Major" v={majors.find((m) => m.id === f.major)?.name ?? "—"} />
              <Summary k="Career" v={careers.find((c) => c.id === f.career)?.title ?? "—"} />
              <Summary k="Weekly Limit" v={`${f.targetHours} hours a week`} />
              <Summary k="Courses So Far" v={`${taken.length} courses`} />
              {imported.length > 0 && <Summary k="Planned From Your Sheet" v={`${imported.length} courses (kept in place)`} />}
              <Summary k="Saved Courses" v={f.priorityCourses.map((p) => p.code).join(", ") || "None"} />
              <Summary k="Plan Length" v={`${f.fiveYear ? 5 : 4} years${f.includeSummer ? ", including summers" : ""}`} />
            </dl>
            {isEdit && <p className="text-xs text-muted">Rebuilding replaces our suggestions; your own and completed courses stay.</p>}
          </div>
        )}

        {error && <p className="mt-4 rounded-md border border-bad/30 bg-bad-soft p-3 text-sm text-bad">{error}</p>}
        {busy && <p className="mt-4 text-sm text-muted animate-pulse">{busy}</p>}

        <div className="mt-6 flex justify-between border-t border-line pt-4">
          <button className="btn btn-ghost" disabled={step === 0 || !!busy} onClick={() => setStep(step - 1)}>
            Back
          </button>
          {step < STEPS.length - 1 ? (
            <button className="btn btn-primary" disabled={!canNext || !!busy} onClick={() => setStep(step + 1)}>
              Continue
            </button>
          ) : (
            <div className="flex gap-2">
              {isEdit && (
                <button
                  className="btn btn-ghost"
                  disabled={!!busy}
                  onClick={async () => {
                    setBusy("Saving…");
                    await fetch("/api/profile", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: saveBody(),
                    });
                    router.push("/dashboard");
                    router.refresh();
                  }}
                >
                  Save only
                </button>
              )}
              <button className="btn btn-primary" disabled={!!busy} onClick={finish}>
                {isEdit ? "Save & build my plan" : "Build my plan"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Summary({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4 px-3 py-2">
      <dt className="text-muted">{k}</dt>
      <dd className="text-right font-medium">{v}</dd>
    </div>
  );
}

function ReviewPanel({
  review,
  setReview,
  classYear,
  setClassYear,
  opt,
  setOpt,
  onApply,
  hasExisting,
}: {
  review: UploadReview;
  setReview: (r: UploadReview | null) => void;
  classYear: number;
  setClassYear: (y: number) => void;
  opt: { planned: boolean; wishlist: boolean; ways: boolean; replace: boolean };
  setOpt: (o: { planned: boolean; wishlist: boolean; ways: boolean; replace: boolean }) => void;
  onApply: () => void;
  hasExisting: boolean;
}) {
  const counts = { completed: 0, inProgress: 0, planned: 0 };
  review.rows.forEach((r) => counts[rowState(r, classYear)]++);
  const custom = review.rows.filter((r) => r.flag === "Custom course").map((r) => r.code);
  const year5 = review.rows.filter((r) => r.year === 5).map((r) => r.code);
  const notCertified = review.ways.filter((w) => w.certified === false);
  const check = (k: keyof typeof opt, label: React.ReactNode) => (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" className="mt-0.5 accent-[var(--accent)]" checked={opt[k]} onChange={(e) => setOpt({ ...opt, [k]: e.target.checked })} />
      <span>{label}</span>
    </label>
  );
  return (
    <div className="space-y-4 rounded-md border border-line p-4">
      <div>
        <p className="text-sm font-medium">Current Class Year</p>
        <p className="text-xs text-muted">Courses before this quarter are marked completed, this quarter in progress, and later ones planned.</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {YEAR_NAMES.map((y, i) => (
            <button key={y} className={`btn btn-sm ${classYear === i + 1 ? "btn-primary" : "btn-ghost"}`} onClick={() => setClassYear(i + 1)}>
              {y}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">
          {counts.completed} completed · {counts.inProgress} in progress · {counts.planned} planned
        </p>
      </div>

      <CourseTable rows={review.rows} setRows={(rows) => setReview({ ...review, rows })} yearOptions={[1, 2, 3, 4, 5]} classYear={classYear} showState />

      <div className="space-y-2 border-t border-line pt-3">
        {check("planned", <>Import the {counts.planned} planned courses; they stay in place when your plan is built.</>)}
        {review.ways.length > 0 &&
          check(
            "ways",
            <>
              Use the WAYS choices from your sheet ({review.ways.map((w) => `${w.code} → ${WAY_LABEL[w.way] ?? w.way}`).join(", ")})
              {notCertified.length > 0 && (
                <span className="block text-xs text-warn">
                  Not certified for that WAYS in ExploreCourses, so it won&apos;t count: {notCertified.map((w) => `${w.code} (${WAY_LABEL[w.way]})`).join(", ")}
                </span>
              )}
            </>,
          )}
        {review.wishlist.length > 0 &&
          check(
            "wishlist",
            <>
              Add your {review.wishlist.length} &ldquo;classes to take&rdquo; as priority courses
              <span className="block text-xs text-muted">{review.wishlist.map((w) => w.code).join(", ")}</span>
            </>,
          )}
        {hasExisting && check("replace", <>Replace the courses currently in your profile with this file</>)}
      </div>

      {(custom.length > 0 || year5.length > 0 || review.ignored.length > 0 || review.repeats.length > 0) && (
        <ul className="space-y-1 text-xs text-muted">
          {custom.length > 0 && <li>Not in the Stanford catalog, so added as custom courses using the units from your sheet: {custom.join(", ")}.</li>}
          {year5.length > 0 && <li>Planned for a fifth year, so your plan will graduate in year 5: {year5.join(", ")}.</li>}
          {review.repeats.length > 0 && <li>Listed more than once and kept once: {review.repeats.join(", ")}.</li>}
          {review.ignored.length > 0 && <li>Skipped (not courses): {review.ignored.join(", ")}.</li>}
        </ul>
      )}

      <div className="flex gap-2">
        <button className="btn btn-primary btn-sm" onClick={onApply}>
          Import {review.rows.length} courses
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => setReview(null)}>
          Discard
        </button>
      </div>
    </div>
  );
}

function CourseTable({
  rows,
  setRows,
  yearOptions,
  classYear,
  showState,
}: {
  rows: TakenRow[];
  setRows: (r: TakenRow[]) => void;
  yearOptions: number[];
  classYear: number;
  showState?: boolean;
}) {
  const update = (i: number, patch: Partial<TakenRow>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const order = (r: TakenRow) => (r.year - 1) * 4 + Q_ORDER[r.quarter];
  const view = rows.map((r, i) => ({ r, i })).sort((a, b) => order(a.r) - order(b.r));
  return (
    <div className="max-h-96 overflow-auto rounded-md border border-line">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-surface-2 text-left text-[11px] font-medium text-muted">
          <tr>
            <th className="py-1.5 pl-2.5 font-medium">Course</th>
            <th className="font-medium">Title</th>
            {showState && <th className="font-medium">Status</th>}
            <th className="font-medium">Year</th>
            <th className="font-medium">Quarter</th>
            <th className="font-medium">Units</th>
            <th />
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {view.map(({ r, i }) => {
            const st = rowState(r, classYear);
            return (
              <tr key={`${r.code}-${i}`} className={st === "completed" ? "text-muted" : ""}>
                <td className="py-1.5 pl-2.5 pr-2">
                  <span className="dept-code font-semibold" style={deptVars(subjectOf(r.code))}>
                    {r.code}
                  </span>
                </td>
                <td className="max-w-[200px] truncate pr-2" title={r.title}>
                  {r.title}
                  {r.flag && <span className="ml-1 text-xs text-warn">({r.flag})</span>}
                </td>
                {showState && (
                  <td className="whitespace-nowrap pr-2 text-xs">
                    <span className={st === "completed" ? "text-ok" : st === "inProgress" ? "text-accent-text" : "text-muted"}>{STATE_TEXT[st]}</span>
                  </td>
                )}
                <td className="pr-1">
                  <select className="input py-1 text-xs" value={r.year} onChange={(e) => update(i, { year: Number(e.target.value) })}>
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>{YEAR_NAMES[y - 1]}</option>
                    ))}
                  </select>
                </td>
                <td className="pr-1">
                  <select className="input py-1 text-xs" value={r.quarter} onChange={(e) => update(i, { quarter: e.target.value as Quarter })}>
                    {(["Aut", "Win", "Spr", "Sum"] as Quarter[]).map((q) => (
                      <option key={q} value={q}>{QUARTER_NAMES[q]}</option>
                    ))}
                  </select>
                </td>
                <td className="w-14 pr-1">
                  <input
                    className="input py-1 text-xs"
                    inputMode="numeric"
                    aria-label={`${r.code} units`}
                    placeholder="–"
                    value={r.units ?? ""}
                    onChange={(e) => update(i, { units: e.target.value ? Number(e.target.value) || undefined : undefined })}
                  />
                </td>
                <td className="pr-1.5">
                  <button className="rounded p-1 text-muted hover:bg-surface-2 hover:text-bad" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={`Remove ${r.code}`}>
                    <XIcon className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

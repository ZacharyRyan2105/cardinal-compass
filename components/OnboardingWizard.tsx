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
  industry: string;
  majors: string[];
  skills: string[];
}
interface TakenRow {
  code: string;
  title: string;
  year: number;
  quarter: Quarter;
  flag?: string;
}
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
  majors: { id: string; name: string; degree: string; description: string }[];
  careers: CareerOpt[];
  industries: string[];
  isEdit: boolean;
}

const STEPS = ["About you", "Career goals", "Completed courses", "Priority courses", "Review"];

export default function OnboardingWizard({ initial, taken: initialTaken, majors, careers, industries, isEdit }: WizardProps) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [f, setF] = useState(initial);
  const [taken, setTaken] = useState<TakenRow[]>(initialTaken);
  const [uploadReview, setUploadReview] = useState<TakenRow[] | null>(null);
  const [uploadNote, setUploadNote] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const careerOptions = careers.filter((c) => (!f.industry || c.industry === f.industry) && (!f.major || c.majors.includes(f.major)));
  const canNext = [Boolean(f.name && f.major), Boolean(f.career), true, true, true][step];

  async function handleFile(file: File) {
    setError("");
    setBusy("Reading your spreadsheet…");
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer());
      const rows: string[][] = [];
      for (const name of wb.SheetNames) {
        rows.push(...(XLSX.utils.sheet_to_json<string[]>(wb.Sheets[name], { header: 1, raw: false, blankrows: false }) as string[][]));
      }
      setBusy("Matching rows to Stanford courses…");
      const res = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows, classYear: f.classYear }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Upload failed");
      setUploadNote(`Found ${data.courses.length} courses in ${rows.length} rows. Review them below before adding.`);
      setUploadReview(
        data.courses.map((c: { code: string; title: string; year: number; quarter: Quarter; found: boolean; confident: boolean }) => ({
          code: c.code,
          title: c.title,
          year: Math.min(c.year, f.classYear),
          quarter: c.quarter,
          flag: !c.found ? "Not in this year's catalog" : !c.confident ? "Quarter is a guess" : undefined,
        })),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function finish() {
    setError("");
    setBusy("Saving your profile…");
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile: { ...f, priorityCourses: f.priorityCourses.map((p) => p.code) },
          taken: taken.map(({ code, year, quarter }) => ({ code, year, quarter })),
        }),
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

  const yearOptions = Array.from({ length: f.classYear }, (_, i) => i + 1);

  const choice = (on: boolean) =>
    `rounded-md border p-3 text-left transition-colors ${on ? "border-accent bg-accent-soft" : "border-line bg-surface hover:bg-surface-2"}`;
  const pill = (on: boolean) => `btn btn-sm ${on ? "btn-primary" : "btn-ghost"}`;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <div className="mb-6">
        <p className="label">
          Step {step + 1} of {STEPS.length}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{isEdit ? "Update your profile" : "Set up your plan"}</h1>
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
              <span className="text-sm font-medium">Class year</span>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {YEAR_NAMES.map((y, i) => (
                  <button key={y} className={pill(f.classYear === i + 1)} onClick={() => set("classYear", i + 1)}>
                    {y}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="text-sm font-medium">Major (declared or intended)</span>
              <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                {majors.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => {
                      set("major", m.id);
                      if (f.career && !careers.find((c) => c.id === f.career)?.majors.includes(m.id)) set("career", "");
                    }}
                    className={choice(f.major === m.id)}
                  >
                    <div className="text-sm font-medium">
                      {m.name} <span className="font-normal text-muted">{m.degree}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-muted">{m.description}</div>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-6 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" className="accent-[var(--accent)]" checked={f.fiveYear} onChange={(e) => set("fiveYear", e.target.checked)} /> Include a fifth year (coterm)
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
              <span className="text-sm font-medium">Industry</span>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {industries.map((ind) => (
                  <button key={ind} className={pill(f.industry === ind)} onClick={() => set("industry", f.industry === ind ? "" : ind)}>
                    {ind}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="text-sm font-medium">Target career</span>
              <p className="text-xs text-muted">Matched to your major via the NCES CIP–SOC crosswalk; skills from O*NET and Lightcast taxonomies.</p>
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
                <span className="font-medium">Maximum weekly workload</span>
                <span className="text-muted">{f.targetHours} hours per quarter</span>
              </div>
              <p className="text-xs text-muted">Total time including class. Around 35 is light, 45 is typical, 55 or more is demanding.</p>
              <input type="range" min={25} max={65} step={1} value={f.targetHours} onChange={(e) => set("targetHours", Number(e.target.value))} className="mt-2 w-full accent-[var(--accent)]" />
            </label>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div className="rounded-md border border-dashed border-line bg-surface-2 p-5 text-center">
              <UploadIcon className="mx-auto h-5 w-5 text-muted" />
              <p className="mt-2 text-sm font-medium">Import coursework from a spreadsheet</p>
              <p className="text-xs text-muted">.xlsx, .xls, or .csv, such as an OnCourse or Axess export or your own tracker.</p>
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

            {uploadReview && (
              <div className="rounded-md border border-line p-3">
                <p className="mb-2 text-sm font-medium">Review imported courses</p>
                <CourseTable rows={uploadReview} setRows={setUploadReview} yearOptions={yearOptions} />
                <div className="mt-3 flex gap-2">
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      const codes = new Set(taken.map((t) => t.code));
                      setTaken([...taken, ...uploadReview.filter((r) => !codes.has(r.code)).map((r) => ({ ...r, flag: undefined }))]);
                      setUploadReview(null);
                      setUploadNote("Courses imported.");
                    }}
                  >
                    Add {uploadReview.length} courses
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setUploadReview(null)}>
                    Discard
                  </button>
                </div>
              </div>
            )}

            <div>
              <p className="text-sm font-medium">Add courses individually</p>
              <div className="mt-1.5">
                <CourseSearch
                  exclude={taken.map((t) => t.code)}
                  onPick={(c) => setTaken([...taken, { code: c.code, title: c.title, year: f.classYear > 1 ? f.classYear - 1 : 1, quarter: c.terms[0] ?? "Aut" }])}
                />
              </div>
              <p className="mt-1 text-xs text-muted">Include courses in progress and any AP or transfer credit you want counted (e.g. MATH 19–21).</p>
            </div>
            {taken.length > 0 ? (
              <CourseTable rows={taken} setRows={setTaken} yearOptions={yearOptions} />
            ) : (
              <p className="text-center text-sm text-muted">No completed courses yet. Incoming students can skip this step.</p>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div>
              <p className="text-sm font-medium">Courses you want to take at Stanford</p>
              <p className="text-xs text-muted">The planner treats these as required and schedules around them.</p>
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
            <p className="text-sm text-muted">Review your answers. The plan is built from these.</p>
            <dl className="divide-y divide-line rounded-md border border-line text-sm">
              <Summary k="Major" v={majors.find((m) => m.id === f.major)?.name ?? "—"} />
              <Summary k="Career" v={careers.find((c) => c.id === f.career)?.title ?? "—"} />
              <Summary k="Maximum load" v={`${f.targetHours} hours per week`} />
              <Summary k="Completed courses" v={`${taken.length}`} />
              <Summary k="Priority courses" v={f.priorityCourses.map((p) => p.code).join(", ") || "None"} />
              <Summary k="Plan length" v={`${f.fiveYear ? 5 : 4} years${f.includeSummer ? ", including summers" : ""}`} />
            </dl>
            {isEdit && <p className="text-xs text-muted">Rebuilding replaces your planned courses. Completed courses are kept.</p>}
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
                      body: JSON.stringify({ profile: { ...f, priorityCourses: f.priorityCourses.map((p) => p.code) }, taken }),
                    });
                    router.push("/dashboard");
                    router.refresh();
                  }}
                >
                  Save without rebuilding
                </button>
              )}
              <button className="btn btn-primary" disabled={!!busy} onClick={finish}>
                {isEdit ? "Save and rebuild plan" : "Build my plan"}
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

function CourseTable({ rows, setRows, yearOptions }: { rows: TakenRow[]; setRows: (r: TakenRow[]) => void; yearOptions: number[] }) {
  const update = (i: number, patch: Partial<TakenRow>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="max-h-80 overflow-auto rounded-md border border-line">
      <table className="w-full text-sm">
        <tbody className="divide-y divide-line">
          {rows.map((r, i) => (
            <tr key={r.code}>
              <td className="py-1.5 pl-2.5 pr-2">
                <span className="dept-code font-semibold" style={deptVars(subjectOf(r.code))}>
                  {r.code}
                </span>
              </td>
              <td className="max-w-[220px] truncate pr-2">
                {r.title}
                {r.flag && <span className="ml-1 text-xs text-warn">({r.flag})</span>}
              </td>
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
              <td className="pr-1.5">
                <button className="rounded p-1 text-muted hover:bg-surface-2 hover:text-bad" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove">
                  <XIcon className="h-3.5 w-3.5" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

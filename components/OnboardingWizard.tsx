"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import CourseSearch from "./CourseSearch";
import { deptStyle, subjectOf } from "@/lib/colors";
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

const STEPS = ["About you", "Career goals", "Courses so far", "Must-takes", "Build my plan"];
const INDUSTRY_EMOJI: Record<string, string> = {
  "Tech & Software": "💻",
  "Finance & Consulting": "📈",
  "Healthcare & Biotech": "🩺",
  "Hardware & Robotics": "🤖",
  "Product & Design": "🎨",
  "Policy & Research": "🏛️",
  Entrepreneurship: "🚀",
};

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
      setUploadNote(`${data.usedAI ? "✨ The AI" : "🔎 Our parser"} found ${data.courses.length} courses in ${rows.length} rows. Review them below.`);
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
      setBusy("Building your plan… (the AI is thinking 🧠)");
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

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <div className="mb-6 text-center">
        <div className="text-5xl">{["👋", "🚀", "📚", "⭐", "🧭"][step]}</div>
        <h1 className="font-display mt-2 text-3xl font-semibold">
          {isEdit ? "Update your profile" : "Let's set up your plan"}
        </h1>
        <p className="text-muted">Step {step + 1} of {STEPS.length}: {STEPS[step]}</p>
        <div className="mx-auto mt-3 flex max-w-md gap-1.5">
          {STEPS.map((s, i) => (
            <button
              key={s}
              onClick={() => i < step && setStep(i)}
              className="h-2.5 flex-1 rounded-full transition-colors"
              style={{ background: i <= step ? "var(--accent)" : "#e9e1f5" }}
              aria-label={s}
            />
          ))}
        </div>
      </div>

      <div className="card p-6 pop" key={step}>
        {step === 0 && (
          <div className="space-y-5">
            <label className="block">
              <span className="font-bold">What should we call you?</span>
              <input className="input mt-1" value={f.name} onChange={(e) => set("name", e.target.value)} />
            </label>
            <div>
              <span className="font-bold">What year are you?</span>
              <div className="mt-2 flex flex-wrap gap-2">
                {YEAR_NAMES.map((y, i) => (
                  <button key={y} className={`btn ${f.classYear === i + 1 ? "btn-primary" : "btn-ghost"}`} onClick={() => set("classYear", i + 1)}>
                    {y}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="font-bold">Your (intended) major</span>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {majors.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => {
                      set("major", m.id);
                      if (f.career && !careers.find((c) => c.id === f.career)?.majors.includes(m.id)) set("career", "");
                    }}
                    className={`rounded-2xl border-2 p-3 text-left transition ${f.major === m.id ? "border-accent bg-[#f6f1ff]" : "border-line bg-white hover:bg-[#fbf9ff]"}`}
                  >
                    <div className="font-bold">
                      {m.name} <span className="text-xs text-muted">({m.degree})</span>
                    </div>
                    <div className="text-xs text-muted">{m.description}</div>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-5">
              <label className="flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={f.fiveYear} onChange={(e) => set("fiveYear", e.target.checked)} /> Plan a 5th year (coterm)
              </label>
              <label className="flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={f.includeSummer} onChange={(e) => set("includeSummer", e.target.checked)} /> Include summer quarters
              </label>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5">
            <div>
              <span className="font-bold">Which industry excites you?</span>
              <div className="mt-2 flex flex-wrap gap-2">
                {industries.map((ind) => (
                  <button key={ind} className={`btn ${f.industry === ind ? "btn-primary" : "btn-ghost"}`} onClick={() => set("industry", f.industry === ind ? "" : ind)}>
                    {INDUSTRY_EMOJI[ind] ?? "✨"} {ind}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="font-bold">Pick a target career</span>
              <p className="text-xs text-muted">Matched to your major via the NCES CIP–SOC crosswalk; skills from O*NET/Lightcast-style taxonomies.</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {careerOptions.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      set("career", c.id);
                      if (!f.industry) set("industry", c.industry);
                    }}
                    className={`rounded-2xl border-2 p-3 text-left transition ${f.career === c.id ? "border-accent bg-[#f6f1ff]" : "border-line bg-white hover:bg-[#fbf9ff]"}`}
                  >
                    <div className="font-bold">{INDUSTRY_EMOJI[c.industry] ?? "✨"} {c.title}</div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {c.skills.slice(0, 4).map((s) => (
                        <span key={s} className="chip bg-[#f2eff8] text-muted">{s}</span>
                      ))}
                    </div>
                  </button>
                ))}
                {careerOptions.length === 0 && <p className="text-muted">No careers for that combination; try another industry.</p>}
              </div>
            </div>
            <label className="block">
              <span className="font-bold">Max workload per quarter: {f.targetHours} hrs/week</span>
              <p className="text-xs text-muted">Total time incl. class. ~35 is chill, ~45 is typical, 55+ is intense.</p>
              <input type="range" min={25} max={65} step={1} value={f.targetHours} onChange={(e) => set("targetHours", Number(e.target.value))} className="mt-2 w-full accent-[var(--accent)]" />
            </label>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="rounded-2xl border-2 border-dashed border-[#c9b1ff] bg-[#faf7ff] p-5 text-center">
              <div className="text-3xl">📄</div>
              <p className="font-bold">Upload your coursework spreadsheet</p>
              <p className="text-sm text-muted">.xlsx, .xls or .csv, e.g. an OnCourse/Axess export or your own tracker. Messy is fine.</p>
              <label className="btn btn-primary mt-3">
                Choose file
                <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])} />
              </label>
              <a href="/sample-coursework.xlsx" className="ml-3 text-sm font-bold text-accent underline">Download a sample file</a>
              {uploadNote && <p className="mt-3 text-sm font-semibold">{uploadNote}</p>}
            </div>

            {uploadReview && (
              <div className="rounded-2xl border-2 border-line p-3">
                <p className="mb-2 font-bold">Review imported courses</p>
                <CourseTable rows={uploadReview} setRows={setUploadReview} yearOptions={yearOptions} />
                <div className="mt-3 flex gap-2">
                  <button
                    className="btn btn-primary"
                    onClick={() => {
                      const codes = new Set(taken.map((t) => t.code));
                      setTaken([...taken, ...uploadReview.filter((r) => !codes.has(r.code)).map((r) => ({ ...r, flag: undefined }))]);
                      setUploadReview(null);
                      setUploadNote("Imported! ✅");
                    }}
                  >
                    Add {uploadReview.length} courses
                  </button>
                  <button className="btn btn-ghost" onClick={() => setUploadReview(null)}>Discard</button>
                </div>
              </div>
            )}

            <div>
              <p className="font-bold">Or add courses one by one</p>
              <CourseSearch
                exclude={taken.map((t) => t.code)}
                onPick={(c) => setTaken([...taken, { code: c.code, title: c.title, year: f.classYear > 1 ? f.classYear - 1 : 1, quarter: c.terms[0] ?? "Aut" }])}
              />
              <p className="mt-1 text-xs text-muted">Include courses you&apos;re taking right now, plus AP/transfer credit you want counted (e.g. MATH 19-21).</p>
            </div>
            {taken.length > 0 ? (
              <CourseTable rows={taken} setRows={setTaken} yearOptions={yearOptions} />
            ) : (
              <p className="text-center text-muted">No courses yet. That&apos;s totally fine for incoming frosh! 🐣</p>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <p>
              <span className="font-bold">Any classes you really want to take at Stanford?</span>
              <br />
              <span className="text-sm text-muted">The AI treats these as must-haves and builds your schedule around them.</span>
            </p>
            <CourseSearch
              exclude={[...f.priorityCourses.map((p) => p.code), ...taken.map((t) => t.code)]}
              onPick={(c) => set("priorityCourses", [...f.priorityCourses, { code: c.code, title: c.title }])}
            />
            <div className="flex flex-wrap gap-2">
              {f.priorityCourses.map((p) => {
                const st = deptStyle(subjectOf(p.code));
                return (
                  <span key={p.code} className="chip text-sm" style={{ background: st.bg, color: st.text, border: `2px solid ${st.border}` }}>
                    ⭐ {p.code} · {p.title}
                    <button className="ml-1 font-black" onClick={() => set("priorityCourses", f.priorityCourses.filter((x) => x.code !== p.code))}>×</button>
                  </span>
                );
              })}
            </div>
            {f.priorityCourses.length === 0 && <p className="text-sm text-muted">Ideas: CS 147, MS&amp;E 178, ECON 140, ME 102, HUMBIO 4B…</p>}
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3 text-center">
            <p className="text-lg">Ready, {f.name || "friend"}! Here&apos;s what we&apos;ll plan around:</p>
            <div className="mx-auto grid max-w-lg gap-2 text-left text-sm">
              <Summary k="🎓 Major" v={majors.find((m) => m.id === f.major)?.name ?? "—"} />
              <Summary k="🚀 Career" v={careers.find((c) => c.id === f.career)?.title ?? "—"} />
              <Summary k="⏱️ Max load" v={`${f.targetHours} hrs/week per quarter`} />
              <Summary k="📚 Courses taken" v={`${taken.length}`} />
              <Summary k="⭐ Must-takes" v={f.priorityCourses.map((p) => p.code).join(", ") || "none"} />
              <Summary k="🗓️ Plan length" v={`${f.fiveYear ? 5 : 4} years${f.includeSummer ? " + summers" : ""}`} />
            </div>
            {isEdit && <p className="text-xs text-muted">Re-building replaces your planned (not taken) courses.</p>}
          </div>
        )}

        {error && <p className="mt-4 rounded-xl bg-[#ffe7e5] p-3 text-sm font-semibold text-[#a8352a]">⚠️ {error}</p>}
        {busy && <p className="mt-4 animate-pulse text-center font-bold text-accent">{busy}</p>}

        <div className="mt-6 flex justify-between">
          <button className="btn btn-ghost" disabled={step === 0 || !!busy} onClick={() => setStep(step - 1)}>
            ← Back
          </button>
          {step < STEPS.length - 1 ? (
            <button className="btn btn-primary" disabled={!canNext || !!busy} onClick={() => setStep(step + 1)}>
              Next →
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
                  Save only
                </button>
              )}
              <button className="btn btn-primary" disabled={!!busy} onClick={finish}>
                {isEdit ? "Save & rebuild plan ✨" : "Build my plan ✨"}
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
    <div className="flex justify-between rounded-xl bg-[#faf7ff] px-3 py-2">
      <span className="font-bold">{k}</span>
      <span className="text-right">{v}</span>
    </div>
  );
}

function CourseTable({ rows, setRows, yearOptions }: { rows: TakenRow[]; setRows: (r: TakenRow[]) => void; yearOptions: number[] }) {
  const update = (i: number, patch: Partial<TakenRow>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="max-h-80 overflow-auto">
      <table className="w-full text-sm">
        <tbody>
          {rows.map((r, i) => {
            const st = deptStyle(subjectOf(r.code));
            return (
              <tr key={r.code} className="border-b border-line last:border-0">
                <td className="py-1.5 pr-2">
                  <span className="chip" style={{ background: st.bg, color: st.text }}>{st.emoji} {r.code}</span>
                </td>
                <td className="max-w-[220px] truncate pr-2">
                  {r.title}
                  {r.flag && <span className="ml-1 text-xs font-bold text-[#b45f06]">⚠ {r.flag}</span>}
                </td>
                <td className="pr-1">
                  <select className="rounded-lg border-2 border-line px-1 py-0.5" value={r.year} onChange={(e) => update(i, { year: Number(e.target.value) })}>
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>{YEAR_NAMES[y - 1]}</option>
                    ))}
                  </select>
                </td>
                <td className="pr-1">
                  <select className="rounded-lg border-2 border-line px-1 py-0.5" value={r.quarter} onChange={(e) => update(i, { quarter: e.target.value as Quarter })}>
                    {(["Aut", "Win", "Spr", "Sum"] as Quarter[]).map((q) => (
                      <option key={q} value={q}>{QUARTER_NAMES[q]}</option>
                    ))}
                  </select>
                </td>
                <td>
                  <button className="px-2 font-black text-muted hover:text-cardinal" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove">×</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

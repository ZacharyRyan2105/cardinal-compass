import Logo from "@/components/Logo";
import { LandingCTA } from "@/components/AuthBits";

const features = [
  {
    title: "Every requirement, scheduled",
    body: "Add your major and the classes you want. We fit in every requirement, quarter by quarter.",
  },
  {
    title: "Realistic weekly hours",
    body: "Real weekly hours from student reviews, so no quarter gets overloaded.",
  },
  {
    title: "Just ask",
    body: "\u201cMake my winter lighter.\u201d The assistant updates your plan and double-checks every change.",
  },
  {
    title: "Built around your career",
    body: "See which classes build the skills employers want, and what to finish before recruiting starts.",
  },
];

/** Static sample of the plan grid for the landing page (illustrative, not a real student's plan). */
const PREVIEW: {
  q: string;
  hours: number;
  level: string;
  courses: [string, string, number, boolean?][];
}[] = [
  {
    q: "Autumn",
    hours: 40,
    level: "Balanced",
    courses: [
      ["CS 106B", "Programming Abstractions", 17],
      ["ECON 50", "Economic Analysis I", 13],
      ["PWR 2", "Writing & Rhetoric 2", 10, true],
    ],
  },
  {
    q: "Winter",
    hours: 44,
    level: "Balanced",
    courses: [
      ["ECON 51", "Economic Analysis II", 13],
      ["STATS 117", "Probability Theory", 10],
      ["CS 107", "Computer Systems", 21, true],
    ],
  },
  {
    q: "Spring",
    hours: 34,
    level: "Balanced",
    courses: [
      ["ECON 102A", "Statistical Methods", 15],
      ["PSYCH 1", "Intro to Psychology", 9],
      ["ENGLISH 90", "Fiction Writing", 10, true],
    ],
  },
];

function PlanPreview() {
  return (
    <div
      className="card p-3 shadow-sm"
      aria-label="Example plan: sophomore year"
      role="img"
    >
      <div className="mb-2 flex items-center justify-between px-1 text-xs">
        <span className="font-semibold">
          Year 2 <span className="font-normal text-muted">· Sophomore</span>
        </span>
        <span className="text-muted">Weekly limit: 50 hrs</span>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {PREVIEW.map((col) => (
          <div
            key={col.q}
            className="flex flex-col gap-1 rounded-lg border border-line bg-surface p-1.5"
          >
            <div className="px-0.5 text-[11px] font-medium text-muted">
              {col.q}
            </div>
            {col.courses.map(([code, title, h, suggested]) => (
              <div
                key={code}
                className={`rounded-md bg-surface-2 px-2 py-1 ${suggested ? "border border-dashed border-muted/60" : ""}`}
              >
                <div className="flex items-center justify-between gap-1 text-[11px] font-semibold">
                  <span>{code}</span>
                  <span className="font-normal text-muted">{h} hrs</span>
                </div>
                <div className="truncate text-[10.5px] text-muted">{title}</div>
                {suggested && (
                  <div className="text-[10px] text-muted">Suggested</div>
                )}
              </div>
            ))}
            <div className="mt-auto px-0.5 pt-1 text-[10.5px] text-muted">
              {col.hours} hrs/week · {col.level}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 rounded-md border border-line bg-surface-2 px-2.5 py-1.5 text-[11px] text-muted">
        <span className="font-medium text-foreground">You:</span> make my winter
        lighter
        <br />
        <span className="font-medium text-foreground">Assistant:</span> I moved
        CS 107 to Spring. Winter drops from 44 to 23 hrs/week.
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-6">
          <Logo full />
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-6 pb-16 pt-20 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <p className="label text-accent-text">
              For Stanford undergraduates
            </p>
            <h1 className="mt-3 max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
              Plan your Stanford degree around the career you want.
            </h1>
            <p className="mt-5 max-w-2xl text-lg text-muted">
              Tell us your major and goals. We&apos;ll build a four-year plan
              you can change just by asking.
            </p>
            <div className="mt-8 flex gap-3">
              <LandingCTA />
            </div>
          </div>
          <PlanPreview />
        </section>

        <section className="border-t border-line bg-surface">
          <div className="mx-auto grid max-w-6xl gap-px bg-line px-0 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((f, i) => (
              <div key={f.title} className="bg-surface p-6">
                <div className="text-xs font-semibold text-accent-text">
                  0{i + 1}
                </div>
                <h3 className="mt-2 font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  {f.body}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <p className="mx-auto max-w-6xl px-6 py-6 text-xs text-muted">
          Course data: ExploreCourses · Workload: OnCourse reviews · Skills:
          O*NET. An MS&amp;E 203 prototype, not affiliated with Stanford.
        </p>
      </footer>
    </div>
  );
}

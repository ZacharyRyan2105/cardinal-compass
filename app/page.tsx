import Logo from "@/components/Logo";
import { LandingCTA } from "@/components/AuthBits";

const features = [
  {
    title: "A complete four-year plan",
    body: "Enter your major, career goal, and must-take courses. The planner schedules every major, WAYS, PWR, COLLEGE, and Language requirement quarter by quarter.",
  },
  {
    title: "Realistic weekly workload",
    body: "Each course carries projected hours per week, calibrated against OnCourse course evaluations, so no quarter exceeds the load you set.",
  },
  {
    title: "Edit by conversation",
    body: "Ask the assistant to lighten a quarter or swap a course. It edits the plan directly and every change is checked against prerequisites and offerings.",
  },
  {
    title: "Aligned with your career",
    body: "See which courses build the skills employers look for, and which to take before internship recruiting begins.",
  },
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-6">
          <Logo />
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-6 pb-16 pt-20">
          <p className="label text-accent-text">For Stanford undergraduates</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
            Plan your Stanford degree around the career you want.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-muted">
            Cardinal Compass turns your requirements, completed coursework, and goals into a balanced quarter-by-quarter plan you can adjust in plain English.
          </p>
          <div className="mt-8 flex gap-3">
            <LandingCTA />
          </div>
        </section>

        <section className="border-t border-line bg-surface">
          <div className="mx-auto grid max-w-6xl gap-px bg-line px-0 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((f, i) => (
              <div key={f.title} className="bg-surface p-6">
                <div className="text-xs font-semibold text-accent-text">0{i + 1}</div>
                <h3 className="mt-2 font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{f.body}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <p className="mx-auto max-w-6xl px-6 py-6 text-xs text-muted">
          Course data from Stanford ExploreCourses; workload from OnCourse evaluations; career skills from O*NET, NCES CIP–SOC, and Lightcast taxonomies. An MS&amp;E 203 prototype, not affiliated with Stanford University.
        </p>
      </footer>
    </div>
  );
}

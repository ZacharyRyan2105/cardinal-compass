import { LandingCTA } from "@/components/AuthBits";

const features = [
  { emoji: "🗓️", title: "Your 4-year plan, generated", body: "Tell us your major, career goal, and must-take classes. The AI builds a quarter-by-quarter plan that covers major, WAYS, PWR, and Language requirements." },
  { emoji: "⏱️", title: "Workload you can actually handle", body: "Every course carries projected hours/week, calibrated against real reference courseloads, so no quarter sneaks up on you." },
  { emoji: "💬", title: "Chat to tweak it", body: "\"Make sophomore winter lighter\" or \"swap ECON 102B for something similar\". The planner edits your grid live." },
  { emoji: "🚀", title: "Built around your career", body: "See which classes build the skills employers want, and why to take some before internship recruiting." },
];

export default function Home() {
  return (
    <main className="flex-1 bg-dots">
      <div className="mx-auto max-w-5xl px-6 py-16">
        <div className="text-center">
          <div className="mb-4 text-6xl">🌲🧭✨</div>
          <h1 className="font-display text-5xl font-semibold leading-tight">
            Plan your Stanford degree <span className="text-accent">without the spreadsheet chaos</span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-muted">
            Cardinal Compass is an AI degree planner for Stanford undergrads. It maps your classes,
            favorite professors, and career goals into a balanced plan you can chat with.
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <LandingCTA />
          </div>
        </div>

        <div className="mt-16 grid gap-5 sm:grid-cols-2">
          {features.map((f, i) => (
            <div key={f.title} className="card p-6" style={{ background: ["#eef4ff", "#effaf1", "#fff3e8", "#f6efff"][i] }}>
              <div className="text-3xl">{f.emoji}</div>
              <h3 className="font-display mt-2 text-xl font-semibold">{f.title}</h3>
              <p className="mt-1 text-muted">{f.body}</p>
            </div>
          ))}
        </div>

        <p className="mt-12 text-center text-xs text-muted">
          Course data from Stanford ExploreCourses · Career skills derived from O*NET / NCES CIP–SOC / Lightcast taxonomies ·
          MS&amp;E 203 prototype, not affiliated with Stanford University.
        </p>
      </div>
    </main>
  );
}

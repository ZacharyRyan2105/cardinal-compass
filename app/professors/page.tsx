import AppNav from "@/components/AppNav";
import ProfessorsClient from "@/components/ProfessorsClient";
import { requireOnboardedProfile } from "@/lib/auth";
import { getCourse } from "@/lib/catalog";
import { getPlan } from "@/lib/db";
import { getProfessor } from "@/lib/professors";
import { courseStates } from "@/lib/progress";

export default async function ProfessorsPage() {
  const profile = await requireOnboardedProfile();
  const items = await getPlan(profile.userId);
  // professors teaching courses already in the plan
  const inPlan = new Map<string, string[]>();
  for (const i of items) for (const p of getCourse(i.courseCode)?.instructors ?? []) inPlan.set(p, [...(inPlan.get(p) ?? []), i.courseCode]);
  return (
    <div className="flex flex-1 flex-col">
      <AppNav />
      <ProfessorsClient
        starred={profile.starredProfessors.map((n) => getProfessor(n) ?? { name: n, courses: [] })}
        inPlan={[...inPlan.entries()].map(([name, codes]) => ({ name, codes })).sort((a, b) => a.name.localeCompare(b.name))}
        planCodes={items.map((i) => i.courseCode)}
        states={courseStates(profile, items)}
      />
    </div>
  );
}

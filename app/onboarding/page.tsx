import AppNav from "@/components/AppNav";
import OnboardingWizard from "@/components/OnboardingWizard";
import { getDisplayName, requireUserId } from "@/lib/auth";
import { CAREERS, INDUSTRIES, MAJORS, getCourse } from "@/lib/catalog";
import { majorCareerFit } from "@/lib/careerFit";
import { getPlan, getProfile } from "@/lib/db";

export default async function OnboardingPage() {
  const userId = await requireUserId();
  const [profile, plan, name] = await Promise.all([getProfile(userId), getPlan(userId), getDisplayName()]);
  const title = (code: string) => getCourse(code)?.title ?? "Custom course (not in the Stanford catalog)";

  return (
    <div className="flex flex-1 flex-col">
      {profile?.onboarded && <AppNav />}
      <OnboardingWizard
        isEdit={Boolean(profile?.onboarded)}
        initial={{
          name: profile?.name || (name === "there" ? "" : name),
          classYear: profile?.classYear ?? 1,
          major: profile?.major ?? "",
          industry: profile?.industry ?? "",
          career: profile?.career ?? "",
          targetHours: profile?.targetHours ?? 45,
          fiveYear: profile?.fiveYear ?? false,
          includeSummer: profile?.includeSummer ?? false,
          priorityCourses: (profile?.priorityCourses ?? []).map((code) => ({ code, title: title(code) })),
        }}
        taken={plan.filter((i) => i.status === "taken").map((i) => ({ code: i.courseCode, title: title(i.courseCode), year: i.year, quarter: i.quarter, units: i.units }))}
        imported={plan.filter((i) => i.status === "pinned").map((i) => ({ code: i.courseCode, title: title(i.courseCode), year: i.year, quarter: i.quarter, units: i.units }))}
        majors={MAJORS.map((m) => ({ id: m.id, name: m.name, degree: m.degree, description: m.description }))}
        careers={CAREERS.map(({ id, title, industry, majors, skills }) => ({ id, title, industry, majors, skills, fit: Object.fromEntries(majors.map((m) => [m, majorCareerFit(id, m)])) }))}
        industries={INDUSTRIES}
      />
    </div>
  );
}

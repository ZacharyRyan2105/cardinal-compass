import AppNav from "@/components/AppNav";
import Dashboard from "@/components/dashboard/Dashboard";
import { requireOnboardedProfile } from "@/lib/auth";
import { CAREERS, MAJOR_MAP } from "@/lib/catalog";
import { getPlan } from "@/lib/db";
import { viewModel } from "@/lib/planTools";

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const { ask } = await searchParams;
  const profile = await requireOnboardedProfile();
  const items = await getPlan(profile.userId);
  const vm = viewModel({ profile, items });
  return (
    <div className="flex flex-1 flex-col">
      <AppNav />
      <Dashboard
        initial={vm}
        greeting={profile.name}
        subtitle={[MAJOR_MAP.get(profile.major) && `${MAJOR_MAP.get(profile.major)!.name} (${MAJOR_MAP.get(profile.major)!.degree})`, ["Frosh", "Sophomore", "Junior", "Senior", "5th year"][profile.classYear - 1]].filter(Boolean).join(" · ")}
        careerTitle={CAREERS.find((c) => c.id === profile.career)?.title}
        initialAsk={typeof ask === "string" ? ask.slice(0, 500) : undefined}
      />
    </div>
  );
}

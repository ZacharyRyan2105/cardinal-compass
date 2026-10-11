import NavBar from "@/components/NavBar";
import Dashboard from "@/components/dashboard/Dashboard";
import { requireOnboardedProfile } from "@/lib/auth";
import { CAREERS } from "@/lib/catalog";
import { getPlan } from "@/lib/db";
import { viewModel } from "@/lib/planTools";

export default async function DashboardPage() {
  const profile = await requireOnboardedProfile();
  const items = await getPlan(profile.userId);
  const vm = viewModel({ profile, items });
  return (
    <div className="flex flex-1 flex-col bg-dots">
      <NavBar />
      <Dashboard initial={vm} greeting={profile.name.split(" ")[0] || "there"} careerTitle={CAREERS.find((c) => c.id === profile.career)?.title} />
    </div>
  );
}

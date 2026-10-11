import AppNav from "@/components/AppNav";
import RequirementsBoard from "@/components/RequirementsBoard";
import { requireOnboardedProfile } from "@/lib/auth";
import { getPlan } from "@/lib/db";
import { viewModel } from "@/lib/planTools";

export default async function RequirementsPage() {
  const profile = await requireOnboardedProfile();
  const items = await getPlan(profile.userId);
  return (
    <div className="flex flex-1 flex-col">
      <AppNav />
      <RequirementsBoard initial={viewModel({ profile, items })} />
    </div>
  );
}

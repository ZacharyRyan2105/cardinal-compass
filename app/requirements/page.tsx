import AppNav from "@/components/AppNav";
import RequirementsBoard from "@/components/RequirementsBoard";
import { requireOnboardedProfile } from "@/lib/auth";
import { assignmentsColumnReady, getPlan } from "@/lib/db";
import { viewModel } from "@/lib/planTools";

export default async function RequirementsPage() {
  const profile = await requireOnboardedProfile();
  const [items, ready] = await Promise.all([getPlan(profile.userId), assignmentsColumnReady()]);
  return (
    <div className="flex flex-1 flex-col">
      <AppNav />
      {!ready && (
        <div className="border-b border-warn/30 bg-warn-soft px-4 py-2 text-center text-sm text-warn">
          Requirement changes can&apos;t be saved yet: run <code>supabase/migrations/003_assignments.sql</code> in the Supabase SQL editor.
        </div>
      )}
      <RequirementsBoard initial={viewModel({ profile, items })} />
    </div>
  );
}

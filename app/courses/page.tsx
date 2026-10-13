import AppNav from "@/components/AppNav";
import BrowseClient from "@/components/BrowseClient";
import { requireOnboardedProfile } from "@/lib/auth";
import { browsePageData } from "@/lib/browsePage";
import { getPlan } from "@/lib/db";

export default async function BrowseCoursesPage() {
  const profile = await requireOnboardedProfile();
  const d = browsePageData(profile, await getPlan(profile.userId));
  return (
    <div className="flex flex-1 flex-col">
      <AppNav />
      <BrowseClient mode="courses" departments={d.departments} savedCourses={d.savedCourses} savedProfessors={d.savedProfessors} planStatus={d.planStatus} />
    </div>
  );
}

import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { getCourse, normalizeCode } from "@/lib/catalog";
import { getProfile, saveProfile } from "@/lib/db";

const Body = z.object({ code: z.string().min(1).max(20), saved: z.boolean() });

/**
 * Save / unsave a course. Saved courses are the profile's priorityCourses (the same list as the
 * onboarding "Saved courses" step), so the planner schedules them on the next build.
 */
export async function POST(req: Request) {
  const u = await apiUser();
  if ("error" in u) return u.error;
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const code = normalizeCode(parsed.data.code);
  if (!getCourse(code)) return Response.json({ error: `${code} isn't in the catalog` }, { status: 404 });
  const profile = await getProfile(u.userId);
  if (!profile) return Response.json({ error: "No profile" }, { status: 404 });
  const set = new Set(profile.priorityCourses);
  if (parsed.data.saved) {
    if (set.size >= 40 && !set.has(code)) return Response.json({ error: "You can save up to 40 courses" }, { status: 400 });
    set.add(code);
  } else set.delete(code);
  profile.priorityCourses = [...set];
  await saveProfile(profile);
  return Response.json({ saved: profile.priorityCourses });
}

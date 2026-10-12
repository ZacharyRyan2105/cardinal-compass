import { apiUser } from "@/lib/auth";
import { getPlan, getProfile } from "@/lib/db";
import { similarCourses } from "@/lib/similar";

export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  const u = await apiUser();
  if ("error" in u) return u.error;
  const { code } = await ctx.params;
  const [profile, plan] = await Promise.all([getProfile(u.userId), getPlan(u.userId)]);
  const exclude = new Set(plan.map((i) => i.courseCode));
  const target = decodeURIComponent(code);
  const at = plan.find((i) => i.courseCode === target);
  return Response.json({ courses: similarCourses(target, profile, exclude, 6, at?.quarter) });
}

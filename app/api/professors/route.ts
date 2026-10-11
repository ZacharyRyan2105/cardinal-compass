import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { getProfile, saveProfile } from "@/lib/db";
import { searchProfessors } from "@/lib/professors";

const Body = z.object({ name: z.string().min(1).max(100), starred: z.boolean() });

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return Response.json({ professors: searchProfessors(q) });
}

/** Star / unstar a professor. Starred professors are favored by the planner and chat. */
export async function POST(req: Request) {
  const u = await apiUser();
  if ("error" in u) return u.error;
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const profile = await getProfile(u.userId);
  if (!profile) return Response.json({ error: "No profile" }, { status: 404 });
  const set = new Set(profile.starredProfessors);
  if (parsed.data.starred) set.add(parsed.data.name);
  else set.delete(parsed.data.name);
  profile.starredProfessors = [...set];
  await saveProfile(profile);
  return Response.json({ starredProfessors: profile.starredProfessors });
}

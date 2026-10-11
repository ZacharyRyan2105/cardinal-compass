import "server-only";
import { auth, currentUser } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { clerkEnabled, DEMO_USER_ID } from "./config";
import { getProfile } from "./db";
import type { Profile } from "./types";

/** Current user's id (Clerk), or the demo user when Clerk isn't configured. */
export async function getUserId(): Promise<string | null> {
  if (!clerkEnabled) {
    await connection(); // per-user data: never prerender, even in demo mode
    return DEMO_USER_ID;
  }
  const { userId } = await auth();
  return userId;
}

/** For API routes: returns the user id or a 401 response. */
export async function apiUser(): Promise<{ userId: string } | { error: Response }> {
  const userId = await getUserId();
  if (!userId) return { error: Response.json({ error: "Unauthorized" }, { status: 401 }) };
  return { userId };
}

export async function getDisplayName(): Promise<string> {
  if (!clerkEnabled) return "Demo Student";
  const user = await currentUser();
  return user?.firstName || user?.username || user?.emailAddresses?.[0]?.emailAddress?.split("@")[0] || "there";
}

/** For pages: signed-in user id, else redirect to sign-in. */
export async function requireUserId(): Promise<string> {
  const userId = await getUserId();
  if (!userId) redirect("/sign-in");
  return userId;
}

/** For pages: signed-in user who has finished onboarding, else redirect. */
export async function requireOnboardedProfile(): Promise<Profile> {
  const userId = await requireUserId();
  const profile = await getProfile(userId);
  if (!profile?.onboarded) redirect("/onboarding");
  return profile;
}

/** Feature flags derived from env vars, so the app runs (in demo mode) before keys exist. */
export const clerkEnabled = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
export const DEMO_USER_ID = "demo-student";

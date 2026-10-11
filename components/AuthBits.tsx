import Link from "next/link";
import { Show, SignInButton, SignUpButton, UserButton } from "@clerk/nextjs";
import { clerkEnabled } from "@/lib/config";

export function UserMenu() {
  if (!clerkEnabled) return <span className="chip">Demo mode</span>;
  return <UserButton />;
}

export function LandingCTA() {
  if (!clerkEnabled) {
    return (
      <Link href="/onboarding" className="btn btn-primary px-5 py-2.5">
        Try the demo
      </Link>
    );
  }
  return (
    <>
      <Show when="signed-out">
        <SignUpButton forceRedirectUrl="/onboarding">
          <button className="btn btn-primary px-5 py-2.5">Get started</button>
        </SignUpButton>
        <SignInButton forceRedirectUrl="/dashboard">
          <button className="btn btn-ghost px-5 py-2.5">Sign in</button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <Link href="/dashboard" className="btn btn-primary px-5 py-2.5">
          Open my plan
        </Link>
      </Show>
    </>
  );
}

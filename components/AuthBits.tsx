import Link from "next/link";
import { Show, SignInButton, SignUpButton, UserButton } from "@clerk/nextjs";
import { clerkEnabled } from "@/lib/config";

export function UserMenu() {
  if (!clerkEnabled) return <span className="chip bg-[#fff3e8] text-[#b45f06]">🧪 Demo mode</span>;
  return <UserButton />;
}

export function LandingCTA() {
  if (!clerkEnabled) {
    return (
      <Link href="/onboarding" className="btn btn-primary text-lg">
        Try the demo 🎉
      </Link>
    );
  }
  return (
    <>
      <Show when="signed-out">
        <SignUpButton forceRedirectUrl="/onboarding">
          <button className="btn btn-primary text-lg">Get started, it&apos;s free 🎉</button>
        </SignUpButton>
        <SignInButton forceRedirectUrl="/dashboard">
          <button className="btn btn-ghost text-lg">I have an account</button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <Link href="/dashboard" className="btn btn-primary text-lg">
          Open my plan →
        </Link>
      </Show>
    </>
  );
}

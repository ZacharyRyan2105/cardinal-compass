import Link from "next/link";
import { UserMenu } from "./AuthBits";

const links = [
  { href: "/dashboard", label: "🗓️ Plan" },
  { href: "/career", label: "🚀 Career fit" },
  { href: "/professors", label: "⭐ Professors" },
  { href: "/onboarding", label: "✏️ Profile" },
];

export default function NavBar() {
  return (
    <header className="sticky top-0 z-30 border-b-2 border-line bg-background/90 backdrop-blur">
      <div className="mx-auto flex max-w-[1500px] items-center gap-4 px-4 py-2.5">
        <Link href="/dashboard" className="font-display text-xl font-semibold text-cardinal wiggle">
          🌲 Cardinal Compass
        </Link>
        <nav className="flex flex-1 flex-wrap gap-1">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-full px-3 py-1 text-sm font-bold text-muted hover:bg-white hover:text-foreground">
              {l.label}
            </Link>
          ))}
        </nav>
        <UserMenu />
      </div>
    </header>
  );
}

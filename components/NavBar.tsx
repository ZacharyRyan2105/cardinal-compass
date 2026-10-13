"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Logo from "./Logo";

const links = [
  { href: "/dashboard", label: "Plan" },
  { href: "/courses", label: "Browse courses" },
  { href: "/professors", label: "Browse professors" },
  { href: "/requirements", label: "Requirements" },
  { href: "/career", label: "Career fit" },
  { href: "/onboarding", label: "Profile" },
];

export default function NavBar({ userMenu }: { userMenu: React.ReactNode }) {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1500px] items-center gap-3 px-4 sm:gap-6">
        <Logo href="/dashboard" />
        {/* scrolls sideways on phones instead of overflowing the page */}
        <nav className="-mx-1 flex min-w-0 flex-1 gap-1 overflow-x-auto px-1 [scrollbar-width:none]">
          {links.map((l) => {
            const active = path === l.href;
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${active ? "bg-surface-2 text-foreground" : "text-muted hover:text-foreground"}`}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>
        {userMenu}
      </div>
    </header>
  );
}

import Link from "next/link";

/** Monogram mark + wordmark. */
/** `full`: always show the wordmark (on app pages it hides on phones to make room for the navigation). */
export default function Logo({ href = "/", full = false }: { href?: string; full?: boolean }) {
  return (
    <Link href={href} className="flex shrink-0 items-center gap-2">
      <span className="flex h-7 w-7 items-center justify-center rounded-[6px] bg-accent text-[11px] font-bold tracking-tight text-accent-fg">CC</span>
      <span className={`${full ? "" : "hidden sm:inline"} text-[15px] font-semibold tracking-tight`}>Cardinal Compass</span>
    </Link>
  );
}

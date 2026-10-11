import Link from "next/link";

/** Monogram mark + wordmark. */
export default function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2">
      <span className="flex h-7 w-7 items-center justify-center rounded-[6px] bg-accent text-[11px] font-bold tracking-tight text-accent-fg">CC</span>
      <span className="text-[15px] font-semibold tracking-tight">Cardinal Compass</span>
    </Link>
  );
}

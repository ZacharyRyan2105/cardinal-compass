/** Minimal stroke icons (24px grid, currentColor). */
type P = { className?: string; filled?: boolean };
const base = (cls = "h-4 w-4") => ({ className: cls, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true });

export const CheckIcon = ({ className }: P) => <svg {...base(className)}><path d="M20 6 9 17l-5-5" /></svg>;
export const CircleIcon = ({ className }: P) => <svg {...base(className)}><circle cx="12" cy="12" r="8" /></svg>;
export const XIcon = ({ className }: P) => <svg {...base(className)}><path d="M18 6 6 18M6 6l12 12" /></svg>;
export const PlusIcon = ({ className }: P) => <svg {...base(className)}><path d="M12 5v14M5 12h14" /></svg>;
export const SendIcon = ({ className }: P) => <svg {...base(className)}><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
export const DownloadIcon = ({ className }: P) => <svg {...base(className)}><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>;
export const RefreshIcon = ({ className }: P) => <svg {...base(className)}><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg>;
export const SwapIcon = ({ className }: P) => <svg {...base(className)}><path d="M7 7h12l-3-3M17 17H5l3 3" /></svg>;
export const TrashIcon = ({ className }: P) => <svg {...base(className)}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>;
export const LockIcon = ({ className }: P) => <svg {...base(className)}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>;
export const UploadIcon = ({ className }: P) => <svg {...base(className)}><path d="M12 20V9M7 14l5-5 5 5M5 4h14" /></svg>;
export const StarIcon = ({ className, filled }: P) => (
  <svg {...base(className)} fill={filled ? "currentColor" : "none"}>
    <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
  </svg>
);
/** Half-filled circle: "in progress". */
export const HalfCircleIcon = ({ className }: P) => (
  <svg {...base(className)}>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" stroke="none" />
  </svg>
);

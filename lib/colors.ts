/**
 * Department hue per subject, rendered as a muted tint by the .dept / .dept-code CSS classes
 * (globals.css), which adapt to light and dark mode.
 */
const HUES: Record<string, number> = {
  CS: 215, MATH: 150, STATS: 175, CME: 175, ECON: 30, "MS&E": 0, ME: 12, ENGR: 340, EE: 340,
  HUMBIO: 320, BIO: 95, CHEM: 48, PHYSICS: 195, PWR: 40, COLLEGE: 35,
};

export function deptHue(subject: string): number {
  if (subject.endsWith("LANG")) return 22;
  return HUES[subject] ?? 260;
}

/** Inline style that sets the hue for .dept / .dept-code. */
export const deptVars = (subject: string) => ({ "--h": deptHue(subject) }) as React.CSSProperties;

export function subjectOf(code: string) {
  return code.slice(0, code.lastIndexOf(" "));
}

export const LOAD_STYLE = {
  light: { bar: "var(--load-light)", label: "Light" },
  balanced: { bar: "var(--load-balanced)", label: "Balanced" },
  heavy: { bar: "var(--load-heavy)", label: "Heavy" },
  overload: { bar: "var(--load-over)", label: "Over target" },
};

/**
 * Courses that may be taken more than once for credit, one per quarter, up to `maxUnits` toward the degree.
 * ATHLETIC 10: "Limit 2 credits per quarter with a maximum of 8 activity units ... towards graduation."
 * Kept separate from lib/catalog.ts so client components can import it without the course catalog.
 */
export const REPEATABLE: Record<string, { maxUnits: number }> = {
  "ATHLETIC 10": { maxUnits: 8 },
};
export const repeatable = (code: string) => REPEATABLE[code];

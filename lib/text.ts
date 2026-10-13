/** Small words that stay lowercase inside a title (unless first or after a colon). */
const SMALL = new Set(["a", "an", "and", "as", "at", "by", "for", "from", "in", "of", "on", "or", "the", "to", "vs", "with"]);

/**
 * Title Case for headings that come from data, e.g. "Field courses (5 ECON, 103+)" -> "Field Courses (5 ECON, 103+)".
 * Text inside parentheses, course codes, and words that already contain capitals or digits are kept as is.
 */
export function titleCase(s: string): string {
  let depth = 0;
  let first = true;
  return s.replace(/(\()|(\))|([A-Za-z][\w'&.-]*)|(:)/g, (m, open, close, word, colon) => {
    if (open) return depth++, m;
    if (close) return (depth = Math.max(0, depth - 1)), m;
    if (colon) return (first = true), m;
    if (!word || depth > 0) return m;
    const keep = /[A-Z0-9]/.test(word.slice(1)) || /\d/.test(word);
    const cap = (w: string) => w.split("-").map((p) => (p ? p[0].toUpperCase() + p.slice(1) : p)).join("-");
    const out = keep ? word : SMALL.has(word.toLowerCase()) && !first ? word.toLowerCase() : cap(word);
    first = false;
    return out;
  });
}

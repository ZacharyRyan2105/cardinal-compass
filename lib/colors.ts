/** Pastel color + emoji per department, used on course cards everywhere. */
const DEPTS: Record<string, { bg: string; border: string; text: string; emoji: string }> = {
  CS: { bg: "#e6efff", border: "#a9c4ff", text: "#2b4fa8", emoji: "💙" },
  MATH: { bg: "#e5f7ea", border: "#9fdcb1", text: "#22703c", emoji: "💚" },
  STATS: { bg: "#e3f6f3", border: "#97d9cd", text: "#1d6c60", emoji: "📊" },
  CME: { bg: "#e3f6f3", border: "#97d9cd", text: "#1d6c60", emoji: "🧮" },
  ECON: { bg: "#fff0e0", border: "#ffc88f", text: "#a5560b", emoji: "🧡" },
  "MS&E": { bg: "#f1e9ff", border: "#c9b1ff", text: "#5b36b8", emoji: "💜" },
  ME: { bg: "#ffe7e5", border: "#ffb0a8", text: "#a8352a", emoji: "⚙️" },
  ENGR: { bg: "#fde9f1", border: "#f5b1cb", text: "#9c2f5b", emoji: "🔧" },
  EE: { bg: "#fde9f1", border: "#f5b1cb", text: "#9c2f5b", emoji: "⚡" },
  HUMBIO: { bg: "#ffe8f3", border: "#ffadd2", text: "#a3236a", emoji: "🩷" },
  BIO: { bg: "#ecf7df", border: "#bde39a", text: "#4b7a1d", emoji: "🧬" },
  CHEM: { bg: "#fff8d9", border: "#f6dd7c", text: "#8a6b00", emoji: "🧪" },
  PHYSICS: { bg: "#e2f4fb", border: "#9ad3ec", text: "#1b6688", emoji: "🪐" },
  PWR: { bg: "#fff3d6", border: "#f8d27a", text: "#8a5c00", emoji: "✍️" },
  COLLEGE: { bg: "#f3eee6", border: "#d9c9ad", text: "#6b5532", emoji: "📚" },
};
const FALLBACK = { bg: "#f2eff8", border: "#d4cbe6", text: "#55497a", emoji: "🌟" };
const LANG = { bg: "#fbeee6", border: "#efc2a4", text: "#8c4a1f", emoji: "🗣️" };

export function deptStyle(subject: string) {
  if (subject.endsWith("LANG")) return LANG;
  return DEPTS[subject] ?? FALLBACK;
}

export function subjectOf(code: string) {
  return code.slice(0, code.lastIndexOf(" "));
}

export const LOAD_COLORS = {
  light: { bar: "#9fdcb1", label: "Light", emoji: "🌱" },
  balanced: { bar: "#7cc4ff", label: "Balanced", emoji: "👌" },
  heavy: { bar: "#ffc36b", label: "Heavy", emoji: "😅" },
  overload: { bar: "#ff8a80", label: "Overloaded", emoji: "🔥" },
};

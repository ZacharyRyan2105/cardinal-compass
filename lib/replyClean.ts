/**
 * Small models occasionally narrate their reasoning ("The user is asking...") and loop until the
 * token cap. Drop repeated sentences and meta-narration so only the actual answer is shown/saved.
 */
const META = /^(the user|the student)\b|^i (should|will|need to|can see|must|am going to)\b|^(therefore|so),? i (should|will)\b|^let me\b/i;
const TOOL_CODE = /^\s*(```\w*|tool_code|print\(|default_api\.|(move|add|remove|swap|clear)_courses?\(|set_target_hours\(|undo_last_change\()/i;

export function cleanReply(text: string): string {
  text = text.split("\n").filter((l) => !TOOL_CODE.test(l)).join("\n");
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const line of text.split("\n")) {
    const sentences = line.match(/[^.!?]+[.!?]*\s*/g) ?? [line];
    const kept = sentences.filter((s) => {
      const k = s.trim().toLowerCase();
      if (!k) return true;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    const joined = kept.join("").trimEnd();
    if (joined.trim()) lines.push(joined);
  }
  const direct = lines.filter((l) => !META.test(l.trim()));
  if (direct.length) return direct.join("\n").trim();
  // everything was narration: salvage the clearest statement of the answer
  const facts = lines.join(" ").match(/[^.!?]*(fulfilled|satisf|scheduled|planned|moved|added|removed|swapped)[^.!?]*[.!?]/i);
  return (facts?.[0] ?? lines[0] ?? "").replace(/^(the user is asking[^.]*\.\s*)/i, "").trim();
}

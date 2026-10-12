/**
 * Deterministic safety check run before the assistant model is called. If a student signals a crisis,
 * respond with care and resources immediately (no AI call, no plan changes).
 */
const CRISIS = /\b(kill(ing)? myself|suicid\w*|hurt(ing)? myself|harm(ing)? myself|self[- ]?harm|end(ing)? my life|take my (own )?life|want(ed)? to die|don'?t want to (live|be alive|be here)|no reason to live|better off dead)\b/i;

export function crisisResponse(text: string): string | null {
  if (!CRISIS.test(text)) return null;
  return [
    "I'm really sorry you're feeling this way. You deserve support right now, and you don't have to handle this alone.",
    "- **Call or text 988** (Suicide & Crisis Lifeline), any time.",
    "- If you're in immediate danger, **call 911**.",
    "- **Stanford CAPS: 650-723-3785**, available 24/7, including after hours.",
    "Whenever you're ready, I can also help lighten your course load. Nothing in your plan has been changed.",
  ].join("\n");
}

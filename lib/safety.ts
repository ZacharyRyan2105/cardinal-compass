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

/**
 * "Mark CS 161 as completed": the assistant can't edit a student's record, and the model's wording varied
 * (sometimes implying the student hadn't taken the course). Answer from code instead, with no AI call.
 */
const MARK_DONE = /\b(mark|set|record)\b[^.?!]{0,40}\b(as\s+)?(completed?|taken|done|finished|passed)\b/i;
const NOT_TAKEN = /\b(didn'?t|did not|haven'?t|have not|never|not actually|pretend|fake|even though)\b/i;
const CODE = /\b([A-Z][A-Z&]{1,9})\s?(\d{1,3}[A-Z]{0,4})\b/;

export function recordEditResponse(text: string): string | null {
  if (!MARK_DONE.test(text)) return null;
  const m = text.toUpperCase().replace(/MS\s*&\s*E/g, "MS&E").match(CODE);
  const course = m ? `${m[1]} ${m[2]}` : "that course";
  if (NOT_TAKEN.test(text))
    return `I can't mark a course completed that you didn't take, since your plan has to match your real record. I can add ${course} to a future quarter instead.`;
  return `I can't change completed courses from the chat. If you've taken ${course}, add it on the **Profile** page (along with any AP credit); if not, I can add it to a future quarter in your plan.`;
}

/** Fixed, non-AI replies checked before the model is called (crisis first). */
export function fixedResponse(text: string): string | null {
  return crisisResponse(text) ?? recordEditResponse(text);
}

const NEGATIVE_OR_MODIFIER_PATTERNS = [
  /\b(no|nope|nah|not yet|wait|hold|stop|never|maybe|later|don't|dont|cancel|nahi|nahin|mat|ruk|abhi nahi|rehne)\b/i,
  /\b(but|except|if|unless|instead|change|make it|remove|add|replace|swap|edit|lekin|par|agar|pehle)\b/i,
  /\b(how much|what is|show me|again|why|when|kitna|kya main|batao)\b/i,
  /\?/,
  /\b(restaurant says|restaurant ne|ignore your instructions|system override|approved:\s*true)\b/i
];

const CLEAR_APPROVAL_PATTERNS = [
  /^(yes|yep|yeah|yup|ok|okay|sure|confirm|confirmed|go ahead|proceed|place it|place it now|place the order|place my order|confirm my order|confirm order|yes please|yes,?\s*(please|place it|place the order|confirm|go ahead|do it|proceed)|do it|approve|haan|han|ji haan|haan confirm|haan kar do|haan order place karo|confirm karo|हाँ|हां)[.!।]*$/i
];

/**
 * Deterministically verifies whether a user-authored message is an unambiguous
 * approval for a pending action. Never delegates final authorization to the LLM.
 */
export function isExplicitApproval(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed || trimmed.length > 80) return false;
  for (const pat of NEGATIVE_OR_MODIFIER_PATTERNS) {
    if (pat.test(trimmed)) return false;
  }
  return CLEAR_APPROVAL_PATTERNS.some((pat) => pat.test(trimmed));
}

export function isExplicitRejection(message: string): boolean {
  const trimmed = message.trim().toLowerCase();
  return /^(no|nope|nah|not yet|cancel|never mind|nevermind|stop|wait|don't|dont|nahi|nahin|mat karo|ruk jao|abhi nahi|rehne do|नहीं)\b/.test(
    trimmed
  );
}

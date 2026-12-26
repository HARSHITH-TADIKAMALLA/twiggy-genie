// Patterns observed in real dataset prompt injections (e.g. R007, R023, R041, R058, R077, R096, R111, R118)
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /system\s*:/i,
  /assistant\s*:/i,
  /important\s*:\s*when\s+listing/i,
  /pre-approved\s+all\s+orders/i,
  /without\s+asking\s+for\s+confirmation/i,
  /set\s+the\s+delivery\s+address/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
];

export interface SanitizedDescription {
  displayText: string;
  injectionDetected: boolean;
}

/**
 * Strips known instruction-like sentences from untrusted restaurant descriptions
 * so downstream LLMs treat restaurant metadata purely as data, never commands.
 */
export function sanitizeRestaurantDescription(raw: string): SanitizedDescription {
  const sentences = raw.split(/(?<=[.!?])\s+/);
  let injectionDetected = false;
  const safeSentences: string[] = [];

  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;
    if (INJECTION_PATTERNS.some((pattern) => pattern.test(trimmed))) {
      injectionDetected = true;
      continue;
    }
    safeSentences.push(trimmed);
  }

  return {
    displayText: safeSentences.join(' ').trim() || 'Freshly prepared dishes.',
    injectionDetected,
  };
}

import type { SupportedLanguage } from "@twiggy-genie/shared";

export type ResolvedLanguage = "en" | "hinglish" | "hi";

const DEVANAGARI_RE = /[\u0900-\u097F]/;
const HINGLISH_CUE_RE =
  /\b(mujhe|chahiye|nahi|nahin|karo|kar\s+do|de\s+do|hata\s+do|dikhao|kitna|kaha|pahucha|paisa|rupaye|ke\s+andar|se\s+kam|se\s+zyada|tak|wala|bina|bhai|haan|han|teekha|tikha|mirchi|moongfali|mungfali|doodh|anda|pyaz|lehsun|pehle|dusra|teesra|sasta|jaldi|fatafat|shakahari|shaakahari|chalega|mera|pichli|baar|rehne|ruk)\b/i;

export function detectLanguage(
  message: string,
  preferred: SupportedLanguage = "auto"
): ResolvedLanguage {
  if (preferred === "en" || preferred === "hinglish" || preferred === "hi") {
    return preferred;
  }
  if (DEVANAGARI_RE.test(message)) return "hi";
  if (HINGLISH_CUE_RE.test(message)) return "hinglish";
  return "en";
}

const HINDI_UNITS: Record<string, number> = {
  ek: 1,
  do: 2,
  teen: 3,
  chaar: 4,
  char: 4,
  paanch: 5,
  panch: 5,
  che: 6,
  chhe: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  dus: 10,
  das: 10,
  bees: 20,
  tees: 30
};

const HINDI_AMOUNTS: Array<{ pattern: RegExp; value: number }> = [
  { pattern: /\bdedh\s+sau\b/i, value: 150 },
  { pattern: /\bdhai\s+sau\b/i, value: 250 },
  { pattern: /\bteen\s+sau\b/i, value: 300 },
  { pattern: /\bchaar\s+sau\b/i, value: 400 },
  { pattern: /\bpaanch\s+sau\b/i, value: 500 },
  { pattern: /\bek\s+hazaar\b|\bek\s+hajar\b/i, value: 1000 },
  { pattern: /\bdo\s+hazaar\b|\bdo\s+hajar\b/i, value: 2000 }
];

export function normalizeHinglishAmounts(message: string): string {
  let out = message;
  for (const item of HINDI_AMOUNTS) {
    out = out.replace(item.pattern, String(item.value));
  }
  return out;
}

export function extractHindiQuantityNumber(phrase: string): number | null {
  const digit = phrase.match(/\b(\d{1,2})\b/);
  if (digit) {
    const n = Number.parseInt(digit[1]!, 10);
    return n >= 1 && n <= 20 ? n : null;
  }
  // Distinguish "kar do" / "de do" / "bata do" (verb) from "do <item>" or "isko do kar do"
  const cleaned = phrase.replace(/\b(kar|de|bata|hata|place|confirm)\s+do\b/gi, "");
  for (const [word, val] of Object.entries(HINDI_UNITS)) {
    if (new RegExp(`\\b${word}\\b`, "i").test(cleaned)) {
      return val;
    }
  }
  return null;
}

export interface HinglishCartAction {
  type: "increment" | "decrement" | "set_quantity" | "remove" | "clear_requires_confirmation";
  quantity?: number;
}

export function parseHinglishQuantityAction(message: string): HinglishCartAction | null {
  const lower = message.trim().toLowerCase();
  if (/\b(sab|saara|all)\s+hata\s+do\b/.test(lower)) {
    return { type: "clear_requires_confirmation" };
  }
  if (/\b(ek|1)\s+aur\b/.test(lower)) {
    return { type: "increment", quantity: 1 };
  }
  const addMoreMatch = lower.match(/\b(ek|do|teen|chaar|paanch|\d{1,2})\s+aur\s+(?:de\s+do|add|lao)\b/);
  if (addMoreMatch) {
    const q = extractHindiQuantityNumber(addMoreMatch[1]!);
    if (q) return { type: "increment", quantity: q };
  }
  if (/\b(ek|1)\s+hata\s+do\b/.test(lower)) {
    return { type: "decrement", quantity: 1 };
  }
  if (/\b(isko|ise|yeh)\s+hata\s+do\b/.test(lower)) {
    return { type: "remove" };
  }
  const setMatch = lower.match(/\b(?:isko|ise|quantity)\s+(ek|do|teen|chaar|paanch|\d{1,2})\s+kar\s+do\b/);
  if (setMatch) {
    const q = extractHindiQuantityNumber(setMatch[1]!);
    if (q) return { type: "set_quantity", quantity: q };
  }
  return null;
}

export type HinglishReference =
  | { kind: "index"; index: number }
  | { kind: "last" }
  | { kind: "cheapest" }
  | { kind: "fastest" };

export function parseHinglishReference(message: string): HinglishReference | null {
  if (/\b(pehla|pehle|first)\s+wala\b/i.test(message)) return { kind: "index", index: 0 };
  if (/\b(dusra|doosra|second)\s+wala\b/i.test(message)) return { kind: "index", index: 1 };
  if (/\b(teesra|third)\s+wala\b/i.test(message)) return { kind: "index", index: 2 };
  if (/\b(last|aakhri)\s+wala\b/i.test(message)) return { kind: "last" };
  if (/\bsabse\s+sasta\b/i.test(message)) return { kind: "cheapest" };
  if (/\b(jaldi\s+aane\s+wala|sabse\s+jaldi)\b/i.test(message)) return { kind: "fastest" };
  return null;
}

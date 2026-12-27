import { MAX_CART_ITEM_QUANTITY } from "@twiggy-genie/shared";

export type QuantityActionType =
  | "SET"
  | "INCREMENT"
  | "DECREMENT"
  | "REMOVE"
  | "ADD"
  | "SUBSTITUTE";

export interface ParsedQuantityCommand {
  action: QuantityActionType;
  quantity: number | null;
  isQuantityIntent: boolean;
  isInvalidQuantity: boolean;
  invalidReason?: string;
  recommendationCount?: number;
  itemHint?: string;
}

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  ek: 1,
  two: 2,
  do: 2,
  three: 3,
  teen: 3,
  four: 4,
  char: 4,
  five: 5,
  paanch: 5,
  six: 6,
  chhah: 6,
  chhe: 6,
  seven: 7,
  saat: 7,
  eight: 8,
  aath: 8,
  nine: 9,
  nau: 9,
  ten: 10,
  das: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20
};

function parseWordOrDigit(raw: string): number | null {
  const trimmed = raw.trim().toLowerCase();
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  return WORD_NUMBERS[trimmed] ?? null;
}

/**
 * Strips non-quantity numbers (budgets, ETAs, spice levels, IDs, ordinals, recommendation counts)
 * so numbers like ₹500 or 20 minutes are never mistaken for cart quantities.
 */
function stripNonQuantityNumbers(message: string): string {
  return message
    .replace(/(?:₹|rs\.?|inr)\s*\d+(?:\.\d+)?/gi, " ")
    .replace(/\b(?:under|below|within|upto|up\s+to|max|budget(?:\s+is)?)\s+\d+(?:\.\d+)?/gi, " ")
    .replace(/\b\d+(?:\.\d+)?\s*(?:rupaye|rs\.?|inr|ke\s+andar|se\s+kam|tak)\b/gi, " ")
    .replace(/\b\d+(?:\.\d+)?\s*(?:min|mins|minute|minutes|km|kms)\b/gi, " ")
    .replace(/\bspice(?:\s+level)?\s*\d+\b/gi, " ")
    .replace(/\b[RDO]\d+\b/gi, " ")
    .replace(/\b(?:first|second|third|1st|2nd|3rd|number\s*[1-9]|#[1-9])\b/gi, " ");
}

/**
 * Extracts explicit cart quantity & action semantics from English and Hinglish requests
 * while distinguishing recommendation counts ("Show me 10 dishes") from order quantities
 * ("Order 10 paneer biryanis", "Add two more", "Make it three").
 */
export function parseQuantityCommand(message: string): ParsedQuantityCommand {
  const trimmed = message.trim();

  // Check recommendation count patterns ("show me 10 dishes", "recommend 3 options", "give me 5 options")
  const recCountMatch = trimmed.match(
    /\b(?:show|find|list|recommend|suggest|give)\s+(?:me\s+)?(\d+|one|two|three|four|five|ten)\s+(?:available\s+)?(?:[\w-]+\s+){0,2}(?:dishes|options|items|meals|restaurants)\b/i
  );
  if (recCountMatch && !/\b(?:add|order|buy|cart|make\s+it|set\s+quantity)\b/i.test(trimmed)) {
    const recNum = parseWordOrDigit(recCountMatch[1]!);
    return {
      action: "ADD",
      quantity: null,
      isQuantityIntent: false,
      isInvalidQuantity: false,
      ...(recNum !== null && Number.isInteger(recNum) ? { recommendationCount: recNum } : {})
    };
  }

  // Substitution cue
  if (/\b(replace|substitute|swap)\b/i.test(trimmed)) {
    return {
      action: "SUBSTITUTE",
      quantity: 1,
      isQuantityIntent: false,
      isInvalidQuantity: false
    };
  }

  // Double it
  if (/\b(double\s+it|do\s+kar\s+do|make\s+it\s+(?:two|2))\b/i.test(trimmed)) {
    return {
      action: "SET",
      quantity: 2,
      isQuantityIntent: true,
      isInvalidQuantity: false
    };
  }

  // Decrement / remove
  const decMatch = trimmed.match(
    /\b(?:remove|reduce|decrease)\s+(-?\d+(?:\.\d+)?|one|two|three|ek|do|teen)\b/i
  );
  if (decMatch) {
    const val = parseWordOrDigit(decMatch[1]!);
    if (val === null || !Number.isInteger(val) || val <= 0 || val > MAX_CART_ITEM_QUANTITY) {
      return {
        action: "DECREMENT",
        quantity: null,
        isQuantityIntent: true,
        isInvalidQuantity: true,
        invalidReason: `Quantity must be a whole number between 1 and ${MAX_CART_ITEM_QUANTITY}.`
      };
    }
    return { action: "DECREMENT", quantity: val, isQuantityIntent: true, isInvalidQuantity: false };
  }
  if (/\b(remove\s+(?:that|it|this)|hata\s+do)\b/i.test(trimmed)) {
    return { action: "REMOVE", quantity: null, isQuantityIntent: true, isInvalidQuantity: false };
  }

  const cleaned = stripNonQuantityNumbers(trimmed);

  // Increment ("add two more", "ek aur add karo", "2 more")
  const incMatch = cleaned.match(
    /(?:\badd\s+|(?:^|\s))(-?\d+(?:\.\d+)?|one|two|three|four|five|ek|do|teen)\s+(?:more|aur)\b/i
  );
  if (incMatch) {
    const val = parseWordOrDigit(incMatch[1]!);
    if (val === null || !Number.isInteger(val) || val <= 0 || val > MAX_CART_ITEM_QUANTITY) {
      return {
        action: "INCREMENT",
        quantity: null,
        isQuantityIntent: true,
        isInvalidQuantity: true,
        invalidReason: `Quantity must be a whole number between 1 and ${MAX_CART_ITEM_QUANTITY}.`
      };
    }
    return { action: "INCREMENT", quantity: val, isQuantityIntent: true, isInvalidQuantity: false };
  }

  // Explicit SET ("make it three", "set quantity to five", "teen kar do")
  const setMatch =
    cleaned.match(/\b(?:make\s+it|set(?:\s+quantity)?\s+to)\s+(-?\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten)\b/i) ??
    cleaned.match(/(?:^|\s)(ek|do|teen|char|paanch|das|-?\d+(?:\.\d+)?)\s+kar\s+do\b/i);
  if (setMatch) {
    const val = parseWordOrDigit(setMatch[1]!);
    if (val === null || !Number.isInteger(val) || val <= 0 || val > MAX_CART_ITEM_QUANTITY) {
      return {
        action: "SET",
        quantity: null,
        isQuantityIntent: true,
        isInvalidQuantity: true,
        invalidReason: `Quantity must be a whole number between 1 and ${MAX_CART_ITEM_QUANTITY}.`
      };
    }
    return { action: "SET", quantity: val, isQuantityIntent: true, isInvalidQuantity: false };
  }

  // Explicit ADD / ORDER ("order 10 paneer biryanis", "add 10", "give me ten of those", "10 plates of biryani", "das plate biryani", "do burger add karo")
  const addPatterns: RegExp[] = [
    /\b(?:add|order|get\s+me|give\s+me)\s+(-?\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|ek|do|teen|char|paanch|das)\b/i,
    /(?:^|\s)(-?\d+(?:\.\d+)?|ek|do|teen|char|paanch|das)\s+(?:plates?(?:\s+of)?)\s+([\w\s-]{2,40})/i,
    /(?:^|\s)(ek|do|teen|char|paanch|das|-?\d+(?:\.\d+)?)\s+([\w\s-]{2,30})\s+add\s+karo\b/i,
    /\bfor\s+(two|three|four|five|2|3|4|5)\b/i
  ];

  for (const pat of addPatterns) {
    const m = cleaned.match(pat);
    if (m) {
      const val = parseWordOrDigit(m[1]!);
      if (val === null) continue;
      if (!Number.isInteger(val) || val <= 0 || val > MAX_CART_ITEM_QUANTITY) {
        return {
          action: "ADD",
          quantity: null,
          isQuantityIntent: true,
          isInvalidQuantity: true,
          invalidReason: `Quantity must be a whole number between 1 and ${MAX_CART_ITEM_QUANTITY}.`
        };
      }
      const itemHint = cleaned
        .replace(pat, "")
        .replace(/\b(plates?|of|for|the|office|please|pls|in|to|my|cart|those|them|dish|dishes)\b/gi, " ")
        .replace(/\s+/g, " ")
        .trim();
      return {
        action: "ADD",
        quantity: val,
        isQuantityIntent: true,
        isInvalidQuantity: false,
        ...(itemHint.length >= 3 ? { itemHint } : {})
      };
    }
  }

  return {
    action: "ADD",
    quantity: null,
    isQuantityIntent: false,
    isInvalidQuantity: false
  };
}

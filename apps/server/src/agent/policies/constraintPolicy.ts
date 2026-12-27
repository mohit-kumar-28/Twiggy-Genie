import {
  ALLERGEN_OPTIONS,
  normalizeAllergens,
  rupeesToPaise,
  type Allergen,
  type Diet,
  type GenieConversationConstraints
} from "@twiggy-genie/shared";
import {
  pickStricterDiet,
  resolveEffectiveBudgetPair,
  type BudgetCandidate
} from "../../modules/discovery/effectiveConstraints.service.js";
import { normalizeHinglishAmounts } from "./language.service.js";

export interface ParsedNaturalConstraints {
  diet?: Diet;
  excludeAllergens: Allergen[];
  unsupportedAllergens: string[];
  budgetPaise?: number;
  budgetInclusive?: boolean;
  maxEtaMinutes?: number;
  minSpice?: number;
  maxSpice?: number;
}

const KNOWN_ALLERGEN_KEYWORDS: Array<{ pattern: RegExp; alias: string }> = [
  { pattern: /\b(peanuts?|groundnuts?|moongfali|mungfali)\b/i, alias: "peanut" },
  { pattern: /\b(tree[\s_-]*nuts?|almonds?|cashews?|walnuts?|pistachios?|badam|kaju)\b/i, alias: "tree_nut" },
  { pattern: /\b(dairy|milk|lactose|doodh|dudh)\b/i, alias: "dairy" },
  { pattern: /\b(gluten|wheat|gehun)\b/i, alias: "gluten" },
  { pattern: /\b(soya?|soybeans?)\b/i, alias: "soy" },
  { pattern: /\b(eggs?|anda|ande)\b/i, alias: "egg" },
  { pattern: /\b(shellfish|prawns?|shrimp|crab|lobster|jhinga)\b/i, alias: "shellfish" }
];

export function parseNaturalConstraints(rawMessage: string): ParsedNaturalConstraints {
  const message = normalizeHinglishAmounts(rawMessage);
  const result: ParsedNaturalConstraints = {
    excludeAllergens: [],
    unsupportedAllergens: []
  };

  // Diet (English + Hinglish, handling negations like "non veg nahi" and "anda nahi")
  if (/\b(jain|jain\s+khana|bina\s+pyaz\s+lehsun|onion\s+garlic\s+nahi)\b/i.test(message)) {
    result.diet = "jain";
  } else if (
    /\b(eggetarian|eat eggs?.*no meat|eggs?\s+but\s+no\s+meat|anda\s+chalega|egg\s+(kha\s+sakta|allowed\s+hai))\b/i.test(
      message
    ) &&
    !/\b(anda|eggs?)\s+(nahi|mat|free)\b/i.test(message)
  ) {
    result.diet = "eggetarian";
  } else if (
    /\b(vegetarian|shakahari|shaakahari|veg\s+only|only\s+veg|sirf\s+veg|veg\s+chahiye|pure\s+veg|no\s+(chicken|meat)|non[\s-]*veg\s+nahi|bina\s+meat)\b/i.test(
      message
    ) ||
    /(?<!non[\s-])\bveg\s+(khana|food|dish|dishes|meal|options?)\b/i.test(message)
  ) {
    result.diet = "veg";
  } else if (
    /\b(non[\s-]*veg\s+chahiye|chicken\s+chalega|meat\s+allowed\s+hai)\b/i.test(message) ||
    (/\bnon[\s-]*veg\b/i.test(message) && !/\bnon[\s-]*veg\s+(nahi|mat)\b/i.test(message))
  ) {
    result.diet = "nonveg";
  }

  // Allergens when phrased with exclusion/allergy intent (English + Hinglish)
  const clauses = message.split(/[,.;]|(?:\bbut\b)|(?:\baur\b)/i);
  const aliases: string[] = [];
  for (const clause of clauses) {
    const hasNegCue =
      /\b(no|without|avoid|allerg(?:y|ic)|free|exclude|nahi|nahin|mat|bina|se\s+allergy)\b/i.test(
        clause
      );
    if (!hasNegCue) continue;
    for (const entry of KNOWN_ALLERGEN_KEYWORDS) {
      if (entry.pattern.test(clause)) {
        aliases.push(entry.alias);
      }
    }
    if (/\bdry\s+fruits?\b/i.test(clause)) {
      result.unsupportedAllergens.push("dry fruits");
    }
  }
  if (aliases.length > 0) {
    result.excludeAllergens = normalizeAllergens(aliases);
  }

  // Detect explicit unknown allergies like "allergic to sesame" or "mustard allergy"
  const unknownMatch = message.match(
    /\ballergic\s+to\s+([a-z\s]{2,24})|\b([a-z]{3,20})\s+allergy\b|\b([a-z]{3,20})\s+se\s+allergy\b/i
  );
  if (unknownMatch) {
    const candidate = (unknownMatch[1] ?? unknownMatch[2] ?? unknownMatch[3] ?? "")
      .trim()
      .toLowerCase();
    const matchedKnown = KNOWN_ALLERGEN_KEYWORDS.some((k) => k.pattern.test(candidate));
    if (
      candidate &&
      !matchedKnown &&
      !ALLERGEN_OPTIONS.some((o) => o.value === candidate)
    ) {
      result.unsupportedAllergens.push(candidate);
    }
  }

  // Budget (English + Hinglish Indian rupees + k shorthand)
  const exclusiveMatch =
    message.match(/\b(under|below|less\s+than)\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)(k)?\b/i) ??
    message.match(/(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)(k)?\s*(?:rupaye|rs\.?)?\s*(?:ke\s+andar|se\s+kam)\b/i);
  const inclusiveMatch =
    message.match(/\b(max(?:imum)?|up\s*to|upto|within|budget(?:\s+is)?)\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)(k)?\b/i) ??
    message.match(/(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)(k)?\s*(?:rupaye|rs\.?)?\s*(?:tak|se\s+zyada\s+nahi)\b/i);

  if (exclusiveMatch) {
    const numStr = exclusiveMatch[2] && /^\d/.test(exclusiveMatch[2]) ? exclusiveMatch[2] : exclusiveMatch[1]!;
    const hasK = Boolean(exclusiveMatch[3] === "k" || (exclusiveMatch[2] === "k" && !/^\d/.test(exclusiveMatch[2])));
    const rawNum = Number.parseFloat(numStr.replace(/,/g, ""));
    if (Number.isFinite(rawNum) && rawNum >= 0) {
      result.budgetPaise = rupeesToPaise(hasK ? rawNum * 1000 : rawNum);
      result.budgetInclusive = false;
    }
  } else if (inclusiveMatch) {
    const numStr = inclusiveMatch[2] && /^\d/.test(inclusiveMatch[2]) ? inclusiveMatch[2] : inclusiveMatch[1]!;
    const hasK = Boolean(inclusiveMatch[3] === "k" || (inclusiveMatch[2] === "k" && !/^\d/.test(inclusiveMatch[2])));
    const rawNum = Number.parseFloat(numStr.replace(/,/g, ""));
    if (Number.isFinite(rawNum) && rawNum >= 0) {
      result.budgetPaise = rupeesToPaise(hasK ? rawNum * 1000 : rawNum);
      result.budgetInclusive = true;
    }
  }

  // Delivery ETA (English + Hinglish)
  if (/\b(half\s+an\s+hour|aadhe\s+ghante\s+mein)\b/i.test(message)) {
    result.maxEtaMinutes = 30;
  } else if (/\bbees\s+min(?:ute)?/i.test(message)) {
    result.maxEtaMinutes = 20;
  } else {
    const etaMatch =
      message.match(/\b(?:within|under|before|in)\s+(\d{1,3})\s*(?:min(?:ute)?s?)\b/i) ??
      message.match(/\b(\d{1,3})\s*(?:min(?:ute)?s?)\s*(?:mein|ke\s+andar|se\s+kam)\b/i);
    if (etaMatch) {
      const mins = Number.parseInt(etaMatch[1]!, 10);
      if (mins > 0 && mins <= 180) {
        result.maxEtaMinutes = mins;
      }
    }
  }

  // Spice level (English + Hinglish)
  if (/\b(extra\s+spicy|bahut\s+teekha|bahut\s+tikha|zyada\s+spicy)\b/i.test(message)) {
    result.minSpice = 5;
  } else if (
    /\b(spicy|teekha|tikha)\b/i.test(message) &&
    !/\b(not\s+too|less|mild|no|kam|halka|bilkul)\s+(spicy|teekha|tikha)\b/i.test(message)
  ) {
    result.minSpice = 4;
  } else if (/\b(no\s+spice|spice[\s-]*free|bilkul\s+spicy\s+nahi|bina\s+mirchi)\b/i.test(message)) {
    result.maxSpice = 0;
  } else if (/\b(mild|not\s+too\s+spicy|less\s+spicy|kam\s+spicy|halka\s+spicy|mirchi\s+kam)\b/i.test(message)) {
    result.maxSpice = 2;
  }

  return result;
}

export function mergeConstraints(
  profile: { diet: Diet; allergens: string[]; defaultBudgetPaise: number | null },
  existing: GenieConversationConstraints | undefined,
  parsed: ParsedNaturalConstraints
): GenieConversationConstraints {
  let effectiveDiet = pickStricterDiet(profile.diet, existing?.diet);
  if (parsed.diet) {
    effectiveDiet = pickStricterDiet(effectiveDiet, parsed.diet);
  }

  const allergenSet = new Set<string>([
    ...profile.allergens,
    ...(existing?.excludeAllergens ?? []),
    ...parsed.excludeAllergens
  ]);

  const budgetCandidates: BudgetCandidate[] = [];
  if (profile.defaultBudgetPaise !== null) {
    budgetCandidates.push({ limitPaise: profile.defaultBudgetPaise, inclusive: true });
  }
  if (parsed.budgetPaise !== undefined) {
    budgetCandidates.push({
      limitPaise: parsed.budgetPaise,
      inclusive: parsed.budgetInclusive ?? true
    });
  } else if (existing?.budgetPaise !== undefined) {
    budgetCandidates.push({
      limitPaise: existing.budgetPaise,
      inclusive: existing.budgetInclusive ?? true
    });
  }
  const { limitPaise: budgetPaise, inclusive: budgetInclusive } =
    resolveEffectiveBudgetPair(budgetCandidates);

  const maxEtaMinutes = parsed.maxEtaMinutes ?? existing?.maxEtaMinutes;
  const minSpice = parsed.minSpice ?? (parsed.maxSpice !== undefined ? undefined : existing?.minSpice);
  const maxSpice = parsed.maxSpice ?? (parsed.minSpice !== undefined ? undefined : existing?.maxSpice);

  return {
    diet: effectiveDiet,
    excludeAllergens: [...allergenSet],
    ...(budgetPaise !== null ? { budgetPaise, budgetInclusive } : {}),
    ...(maxEtaMinutes !== undefined ? { maxEtaMinutes } : {}),
    ...(minSpice !== undefined ? { minSpice } : {}),
    ...(maxSpice !== undefined ? { maxSpice } : {})
  };
}

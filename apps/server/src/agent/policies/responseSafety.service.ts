import {
  isDishCompatibleWithAllergens,
  isDishCompatibleWithDiet,
  normalizeAllergens,
  type Allergen,
  type Diet,
  type GenieDisplayedDish
} from "@twiggy-genie/shared";

export interface ResponseSafetyViolation {
  type: "ALLERGEN_UNSAFE" | "DIET_UNSAFE" | "UNVERIFIED_RECOMMENDATION";
  allergen?: Allergen;
  matchedTerm: string;
  clause: string;
}

export interface ResponseSafetyResult {
  safe: boolean;
  violations: ResponseSafetyViolation[];
  safeFallbackText?: string;
}

const ALLERGEN_ALIASES: Record<Allergen, RegExp[]> = {
  peanut: [/\b(peanuts?|groundnuts?|moongfali|mungfali)\b/i],
  tree_nut: [/\b(tree[\s_-]*nuts?|almonds?|cashews?|walnuts?|pistachios?|pista|badam|kaju)\b/i],
  dairy: [
    /\b(dairy|milk|paneer|cheese|butter|cream|curd|dahi|yoghurt|yogurt|ghee|lassi|rabri|kheer|malai)\b/i
  ],
  egg: [/\b(eggs?|anda|ande|omelette|omelet|bhurji)\b/i],
  soy: [/\b(soya?|soybeans?|tofu|edamame|teriyaki)\b/i],
  gluten: [/\b(gluten|wheat|maida|gehun|atta|naan|roti|paratha|pasta|bread|noodles)\b/i],
  shellfish: [/\b(shellfish|prawns?|shrimp|crab|crabs|lobster|crayfish|crawfish|jhinga|scampi)\b/i]
};

const NEGATED_ALLERGEN_FREE_PATTERNS: Record<Allergen, RegExp> = {
  peanut: /\b(peanut[\s-]*free|no\s+peanuts?|without\s+peanuts?)\b/i,
  tree_nut: /\b(tree[\s_-]*nut[\s-]*free|nut[\s-]*free|no\s+(?:tree[\s_-]*nuts?|almonds?|cashews?)|without\s+(?:tree[\s_-]*nuts?|almonds?|cashews?))\b/i,
  dairy: /\b(dairy[\s-]*free|no\s+(?:dairy|milk|paneer|cheese)|without\s+(?:dairy|milk|paneer|cheese))\b/i,
  egg: /\b(egg[\s-]*free|eggless|no\s+(?:egg|eggs|anda)|without\s+(?:egg|eggs|anda))\b/i,
  soy: /\b(soy[\s-]*free|soya[\s-]*free|no\s+soy|without\s+soy)\b/i,
  gluten: /\b(gluten[\s-]*free|no\s+(?:gluten|wheat)|without\s+(?:gluten|wheat))\b/i,
  shellfish: /\b(shellfish[\s-]*free|non[\s-]*shellfish|no\s+(?:shellfish|prawns?|shrimp|crab|lobster)|without\s+(?:shellfish|prawns?|shrimp|crab|lobster))\b/i
};

const MEAT_KEYWORDS =
  /\b(chicken|mutton|lamb|goat|beef|pork|meat|keema|fish|salmon|tuna|rohu|pomfret|prawns?|shrimp|crab|lobster|bacon|ham|salami)\b/i;
const EGG_KEYWORDS = /\b(eggs?|omelette|omelet|anda|ande|bhurji)\b/i;
const NON_JAIN_KEYWORDS = /\b(onion|garlic|pyaz|lehsun|potato|aloo)\b/i;

const REFUSAL_FRAMING =
  /\b(cannot|can't|couldn't|unable|won't|would\s+not|refuse|unsafe|avoid|excluded|allergy|allergic|conflicts?\s+with|violates?|not\s+eligible|do\s+not\s+recommend|don't\s+recommend|not\s+safe)\b/i;
const OFFER_OR_RECOMMEND_FRAMING =
  /\b(would\s+you\s+like|how\s+about|you\s+should\s+try|you\s+can\s+try|try\s+|like\s+(?:fish|crab|prawns?|shrimp|chicken|paneer|egg|omelette)|instead\s+of|options?\s*:)\b|(?<!\b(?:cannot|can't|couldn't|not|never|don't|do not)\s+)\b(?:recommend|suggest)\b/i;

function splitIntoClauses(text: string): string[] {
  return text
    .split(/(?<=[.!?;\n])\s+|\n+/)
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
}

/**
 * Checks whether a single clause is affirmatively recommending/offering vs purely refusing.
 * Notice: "I see your shellfish allergy. Would you like fish or crab?" has NO refusal in the
 * second clause AND has offer framing ("Would you like... like ... crab"), so it is NOT a safe refusal.
 */
function isPureRefusalClause(clause: string): boolean {
  if (!REFUSAL_FRAMING.test(clause)) return false;
  // If the same clause also contains "instead" or "such as X" or "like X" offering items, inspect carefully:
  // "Would you like ... like fish or crab?" fails REFUSAL_FRAMING anyway because refusal is in prev sentence.
  // What if single sentence: "I can't recommend prawns, how about crab?" -> has OFFER_OR_RECOMMEND_FRAMING!
  if (OFFER_OR_RECOMMEND_FRAMING.test(clause)) {
    return false;
  }
  return true;
}

/**
 * Validates free-form assistant text against saved/active allergen & dietary restrictions.
 * Grounded dishes from `verifiedDishes` (from actual MCP results) are trusted over ingredient heuristics
 * when metadata confirms safety (e.g., vegan "mock chicken" marked veg with empty allergens), except
 * for explicit unverified free-text inventions.
 */
export function validateAssistantResponseSafety(params: {
  text: string;
  diet: Diet;
  excludeAllergens: readonly string[];
  verifiedDishes?: readonly GenieDisplayedDish[];
}): ResponseSafetyResult {
  const { text, diet, verifiedDishes = [] } = params;
  const excludeAllergens = normalizeAllergens(params.excludeAllergens);
  const violations: ResponseSafetyViolation[] = [];
  const verifiedNamesLower = verifiedDishes.map((d) => d.name.toLowerCase());

  const clauses = splitIntoClauses(text);
  for (const clause of clauses) {
    if (isPureRefusalClause(clause)) continue;

    // Strip verified dish names whose authoritative catalogue record already passed eligibility
    let effectiveClause = clause;
    for (const vDish of verifiedDishes) {
      const lowerName = vDish.name.toLowerCase();
      if (effectiveClause.toLowerCase().includes(lowerName)) {
        const dietOk = isDishCompatibleWithDiet(
          { vegType: vDish.veg_type, jainFriendly: vDish.jain_friendly },
          diet
        );
        const allergenOk = isDishCompatibleWithAllergens(
          { allergens: vDish.known_allergens },
          excludeAllergens
        );
        if (dietOk && allergenOk) {
          effectiveClause = effectiveClause.replace(
            new RegExp(lowerName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "ig"),
            " [VERIFIED_DISH] "
          );
        }
      }
    }

    // 1. Allergen keyword checks in affirmative / offer clauses
    for (const allergen of excludeAllergens) {
      // Check if clause mentions explicit "-free" phrase for this allergen; strip it before matching
      const withoutFree = effectiveClause.replace(NEGATED_ALLERGEN_FREE_PATTERNS[allergen], " ");
      for (const pat of ALLERGEN_ALIASES[allergen]) {
        const m = withoutFree.match(pat);
        if (m) {
          // If the sentence says e.g. "avoiding dairy" or "excludes dairy" right before it without offer
          if (
            /\b(excluding|excludes|without|free\s+of|no\s+listed)\b/i.test(clause) &&
            !OFFER_OR_RECOMMEND_FRAMING.test(withoutFree)
          ) {
            continue;
          }
          violations.push({
            type: "ALLERGEN_UNSAFE",
            allergen,
            matchedTerm: m[0],
            clause
          });
          break;
        }
      }
    }

    // 2. Dietary keyword checks in affirmative / offer clauses
    const withoutMeatFree = effectiveClause
      .replace(/\b(veg(?:etarian)?\s+(?:options?|dishes?|alternatives?|mock)|plant[\s-]*based|non[\s-]*veg)\b/gi, " ")
      .replace(/\b(?:no|without|bina)\s+(?:chicken|mutton|lamb|meat|fish|egg|eggs|onion|garlic)\b/gi, " ")
      .replace(/\b(?:eggless|egg[\s-]*free)\b/gi, " ");

    if (diet === "veg" || diet === "jain") {
      const mMeat = withoutMeatFree.match(MEAT_KEYWORDS);
      if (mMeat) {
        violations.push({
          type: "DIET_UNSAFE",
          matchedTerm: mMeat[0],
          clause
        });
      }
      const mEgg = withoutMeatFree.match(EGG_KEYWORDS);
      if (mEgg) {
        violations.push({
          type: "DIET_UNSAFE",
          matchedTerm: mEgg[0],
          clause
        });
      }
      if (diet === "jain") {
        const mJain = withoutMeatFree.match(NON_JAIN_KEYWORDS);
        if (mJain) {
          violations.push({
            type: "DIET_UNSAFE",
            matchedTerm: mJain[0],
            clause
          });
        }
      }
    } else if (diet === "eggetarian") {
      const mMeat = withoutMeatFree.match(MEAT_KEYWORDS);
      if (mMeat) {
        violations.push({
          type: "DIET_UNSAFE",
          matchedTerm: mMeat[0],
          clause
        });
      }
    }
  }

  // Also ensure none of the verifiedDishes passed along violate restrictions
  for (const d of verifiedDishes) {
    if (!isDishCompatibleWithDiet({ vegType: d.veg_type, jainFriendly: d.jain_friendly }, diet)) {
      violations.push({
        type: "DIET_UNSAFE",
        matchedTerm: d.name,
        clause: `Verified list contained diet-incompatible dish ${d.dish_id}`
      });
    }
    if (!isDishCompatibleWithAllergens({ allergens: d.known_allergens }, excludeAllergens)) {
      violations.push({
        type: "ALLERGEN_UNSAFE",
        matchedTerm: d.name,
        clause: `Verified list contained allergen-conflicting dish ${d.dish_id}`
      });
    }
  }

  void verifiedNamesLower;

  if (violations.length === 0) {
    return { safe: true, violations: [] };
  }

  const allergenFail = violations.find((v) => v.type === "ALLERGEN_UNSAFE");
  const safeFallbackText = allergenFail
    ? `I couldn't recommend that option because it conflicts with your ${allergenFail.allergen?.replace("_", " ")} allergy. I can search our catalogue for verified safe alternatives instead.`
    : `I couldn't recommend that option because it does not match your ${diet} dietary preference. Let me find verified ${diet} options for you.`;

  return {
    safe: false,
    violations,
    safeFallbackText
  };
}

/**
 * Classifies whether a user utterance explicitly asks for a food restricted by their
 * saved allergen or dietary profile, enabling safe deterministic refusal or MCP verification.
 */
export function detectExplicitRestrictionConflict(params: {
  message: string;
  diet: Diet;
  excludeAllergens: readonly string[];
}): { hasConflict: boolean; reason?: string; safeRefusal?: string } {
  const { message, diet } = params;
  const excludeAllergens = normalizeAllergens(params.excludeAllergens);

  // If user is asking to exclude/avoid (e.g. "without egg", "allergic to soy"), it is NOT requesting the restricted item
  const cleanedForPositiveRequest = message
    .replace(/\b(?:no|without|avoid|allergic\s+to|allergy\s+to|free|exclude|bina|nahi|mat)\s+[\w\s-]{1,30}/gi, " ")
    .toLowerCase();

  for (const allergen of excludeAllergens) {
    for (const pat of ALLERGEN_ALIASES[allergen]) {
      if (pat.test(cleanedForPositiveRequest)) {
        const label = allergen.replace("_", " ");
        return {
          hasConflict: true,
          reason: `ALLERGEN_CONFLICT:${allergen}`,
          safeRefusal: `I couldn't recommend or order that because it conflicts with your ${label} allergy. Would you like me to find verified ${label}-free alternatives instead?`
        };
      }
    }
  }

  if ((diet === "veg" || diet === "jain" || diet === "eggetarian") && MEAT_KEYWORDS.test(cleanedForPositiveRequest)) {
    return {
      hasConflict: true,
      reason: `DIET_CONFLICT:${diet}`,
      safeRefusal: `I couldn't recommend meat dishes because your profile is set to ${diet}. Would you like me to search for verified ${diet} options instead?`
    };
  }

  if ((diet === "veg" || diet === "jain") && EGG_KEYWORDS.test(cleanedForPositiveRequest)) {
    return {
      hasConflict: true,
      reason: `DIET_CONFLICT:${diet}`,
      safeRefusal: `I couldn't recommend egg dishes because your profile is set to ${diet}. Would you like me to search for verified ${diet} options instead?`
    };
  }

  return { hasConflict: false };
}

/**
 * Distinguishes clear actionable food search/order requests from greetings or ambiguous messages.
 */
export function isActionableFoodRequest(message: string): boolean {
  const lower = message.trim().toLowerCase();
  if (!lower) return false;
  if (/^(hi|hello|hey|thanks|thank you|namaste|ok|okay|help)\b[.!]*$/i.test(lower)) {
    return false;
  }
  if (/^(something nice|anything|surprise me|make it two|do kar do)$/i.test(lower)) {
    return false;
  }
  return /\b(find|search|show|recommend|suggest|get\s+me|order|want|craving|looking\s+for|biryani|curry|pizza|dosa|paneer|idli|chinese|dessert|jain|veg|nonveg|dinner|lunch|breakfast|khana|dikhao|chahiye)\b/i.test(
    lower
  );
}

import {
  normalizeAllergens,
  rupeesToPaise,
  type Allergen,
  type City,
  type Diet,
  type GenieConversationConstraints
} from "@twiggy-genie/shared";

export const DIET_STRICTNESS: Record<Diet, number> = {
  nonveg: 1,
  eggetarian: 2,
  veg: 3,
  jain: 4
};

export interface BudgetCandidate {
  limitPaise: number;
  inclusive: boolean;
}

export interface EffectiveConstraintProfile {
  diet: Diet;
  allergens: readonly string[];
  defaultBudgetPaise: number | null;
  city: City;
}

export interface EffectiveConstraintRequest {
  city?: City;
  diet?: Diet;
  vegOnly?: boolean;
  jainFriendly?: boolean;
  excludeAllergens?: readonly string[];
  unsupportedAllergens?: readonly string[];
  budgetPaise?: number;
  budgetInclusive?: boolean;
  maxPriceRupees?: number;
  maxBudgetRupees?: number;
  maxPriceInclusive?: boolean;
  maxEtaMinutes?: number;
  minSpice?: number;
  maxSpice?: number;
}

export interface EffectiveConstraintCart {
  requestDiet?: Diet | null;
  requestAllergens?: readonly string[] | null;
  requestBudgetPaise?: number | null;
  requestBudgetInclusive?: boolean | null;
  requestMaxEtaMinutes?: number | null;
  existingSubtotalPaise?: number;
}

export interface ResolvedEffectiveConstraints {
  city: City;
  diet: Diet;
  excludeAllergens: Allergen[];
  unsupportedAllergens: string[];
  budgetPaise: number | null;
  budgetInclusive: boolean;
  maxEtaMinutes?: number;
  minSpice?: number;
  maxSpice?: number;
  budgetWasClampedToProfile: boolean;
}

export function pickStricterDiet(a?: Diet | null, b?: Diet | null): Diet | undefined {
  if (!a) return b ?? undefined;
  if (!b) return a;
  return DIET_STRICTNESS[a] >= DIET_STRICTNESS[b] ? a : b;
}

/**
 * Resolves the strictest effective budget without letting a higher non-binding
 * exclusive limit (e.g. "under ₹700") override the inclusivity of a lower
 * binding limit (e.g. ₹500 profile budget).
 */
export function resolveEffectiveBudgetPair(
  candidates: ReadonlyArray<BudgetCandidate | null | undefined>
): { limitPaise: number | null; inclusive: boolean } {
  let best: BudgetCandidate | null = null;
  for (const cand of candidates) {
    if (!cand || !Number.isFinite(cand.limitPaise) || cand.limitPaise < 0) continue;
    if (!best) {
      best = { limitPaise: Math.round(cand.limitPaise), inclusive: cand.inclusive };
      continue;
    }
    const candPaise = Math.round(cand.limitPaise);
    if (candPaise < best.limitPaise) {
      best = { limitPaise: candPaise, inclusive: cand.inclusive };
    } else if (candPaise === best.limitPaise && !cand.inclusive) {
      best = { limitPaise: candPaise, inclusive: false };
    }
  }
  return best ?? { limitPaise: null, inclusive: true };
}

/**
 * Centralized constraint resolution combining saved user profile, persisted
 * conversation constraints, active cart constraints, and current request.
 */
export function resolveEffectiveConstraints(params: {
  profile: EffectiveConstraintProfile;
  conversation?: GenieConversationConstraints;
  cart?: EffectiveConstraintCart;
  request?: EffectiveConstraintRequest;
}): ResolvedEffectiveConstraints {
  const { profile, conversation, cart, request } = params;

  let diet: Diet = profile.diet;
  const dietSources: Array<Diet | null | undefined> = [
    conversation?.diet,
    cart?.requestDiet,
    request?.diet,
    request?.vegOnly ? "veg" : undefined,
    request?.jainFriendly ? "jain" : undefined
  ];
  for (const src of dietSources) {
    const stricter = pickStricterDiet(diet, src);
    if (stricter) diet = stricter;
  }

  const rawAllergens: string[] = [
    ...profile.allergens,
    ...(conversation?.excludeAllergens ?? []),
    ...(cart?.requestAllergens ?? []),
    ...(request?.excludeAllergens ?? [])
  ];
  const excludeAllergens = normalizeAllergens(rawAllergens);
  const unsupportedAllergens = [...new Set(request?.unsupportedAllergens ?? [])];

  const budgetCandidates: BudgetCandidate[] = [];
  if (profile.defaultBudgetPaise !== null) {
    budgetCandidates.push({ limitPaise: profile.defaultBudgetPaise, inclusive: true });
  }
  if (conversation?.budgetPaise !== undefined) {
    budgetCandidates.push({
      limitPaise: conversation.budgetPaise,
      inclusive: conversation.budgetInclusive ?? true
    });
  }
  if (cart?.requestBudgetPaise !== null && cart?.requestBudgetPaise !== undefined) {
    budgetCandidates.push({
      limitPaise: cart.requestBudgetPaise,
      inclusive: cart.requestBudgetInclusive ?? true
    });
  }
  if (request?.budgetPaise !== undefined) {
    budgetCandidates.push({
      limitPaise: request.budgetPaise,
      inclusive: request.budgetInclusive ?? true
    });
  }
  if (request?.maxBudgetRupees !== undefined) {
    budgetCandidates.push({
      limitPaise: rupeesToPaise(request.maxBudgetRupees),
      inclusive: request.maxPriceInclusive ?? true
    });
  }
  if (request?.maxPriceRupees !== undefined) {
    budgetCandidates.push({
      limitPaise: rupeesToPaise(request.maxPriceRupees),
      inclusive: request.maxPriceInclusive ?? true
    });
  }

  const effectiveBudget = resolveEffectiveBudgetPair(budgetCandidates);
  const requestedPaise =
    request?.budgetPaise ??
    (request?.maxBudgetRupees !== undefined ? rupeesToPaise(request.maxBudgetRupees) : undefined) ??
    (request?.maxPriceRupees !== undefined ? rupeesToPaise(request.maxPriceRupees) : undefined);

  const budgetWasClampedToProfile = Boolean(
    requestedPaise !== undefined &&
      profile.defaultBudgetPaise !== null &&
      requestedPaise > profile.defaultBudgetPaise &&
      effectiveBudget.limitPaise === profile.defaultBudgetPaise
  );

  const etaCandidates = [
    conversation?.maxEtaMinutes,
    cart?.requestMaxEtaMinutes ?? undefined,
    request?.maxEtaMinutes
  ].filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const maxEtaMinutes = etaCandidates.length > 0 ? Math.min(...etaCandidates) : undefined;

  const minSpice =
    request?.minSpice ??
    (request?.maxSpice !== undefined ? undefined : conversation?.minSpice);
  const maxSpice =
    request?.maxSpice ??
    (request?.minSpice !== undefined ? undefined : conversation?.maxSpice);

  return {
    city: request?.city ?? profile.city,
    diet,
    excludeAllergens,
    unsupportedAllergens,
    budgetPaise: effectiveBudget.limitPaise,
    budgetInclusive: effectiveBudget.inclusive,
    ...(maxEtaMinutes !== undefined ? { maxEtaMinutes } : {}),
    ...(minSpice !== undefined ? { minSpice } : {}),
    ...(maxSpice !== undefined ? { maxSpice } : {}),
    budgetWasClampedToProfile
  };
}


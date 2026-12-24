import { paiseToRupees, type CartPricingBreakdown } from "@twiggy-genie/shared";

export interface PricingPolicyConfig {
  deliveryFeePaise: number;
  packagingFeePaise: number;
  taxRateBps: number; // Basis points: 500 = 5.00%
}

export function getPricingPolicyConfig(): PricingPolicyConfig {
  const deliveryFeePaise = Math.max(0, Math.trunc(Number(process.env.DELIVERY_FEE_PAISE ?? 0) || 0));
  const packagingFeePaise = Math.max(
    0,
    Math.trunc(Number(process.env.PACKAGING_FEE_PAISE ?? 0) || 0)
  );
  const taxRateBps = Math.max(0, Math.trunc(Number(process.env.TAX_RATE_BPS ?? 0) || 0));
  return { deliveryFeePaise, packagingFeePaise, taxRateBps };
}

export interface PricedLineInput {
  unitPricePaise: number;
  quantity: number;
}

export interface EffectiveBudgetInput {
  profileBudgetPaise: number | null;
  requestBudgetPaise: number | null;
  requestBudgetInclusive?: boolean;
}

/**
 * Resolves the stricter applicable budget between user profile and request-specific budget.
 */
export function resolveEffectiveCartBudget(input: EffectiveBudgetInput): {
  effectiveBudgetPaise: number | null;
  inclusive: boolean;
} {
  const candidates: number[] = [];
  if (input.profileBudgetPaise !== null) candidates.push(input.profileBudgetPaise);
  if (input.requestBudgetPaise !== null) candidates.push(input.requestBudgetPaise);

  if (candidates.length === 0) {
    return { effectiveBudgetPaise: null, inclusive: true };
  }

  const effectiveBudgetPaise = Math.min(...candidates);
  // Strict exclusive mode applies when requestBudgetInclusive is explicitly false
  // and the request budget is at least as strict as the profile budget.
  const inclusive =
    input.requestBudgetPaise !== null &&
    input.requestBudgetInclusive === false &&
    input.requestBudgetPaise === effectiveBudgetPaise
      ? false
      : true;

  return { effectiveBudgetPaise, inclusive };
}

/**
 * Authoritative integer-paise cart pricing calculator.
 * Never accepts client-supplied prices, discounts, taxes, or totals.
 */
export function calculateCartPricing(
  items: readonly PricedLineInput[],
  budget: EffectiveBudgetInput,
  policy: PricingPolicyConfig = getPricingPolicyConfig()
): CartPricingBreakdown {
  let subtotalPaise = 0;
  for (const item of items) {
    subtotalPaise += item.unitPricePaise * item.quantity;
  }

  const hasItems = items.length > 0 && subtotalPaise > 0;
  const deliveryFeePaise = hasItems ? policy.deliveryFeePaise : 0;
  const packagingFeePaise = hasItems ? policy.packagingFeePaise : 0;
  const taxPaise = hasItems ? Math.round((subtotalPaise * policy.taxRateBps) / 10000) : 0;
  const discountPaise = 0;
  const totalAmountPaise =
    subtotalPaise + deliveryFeePaise + packagingFeePaise + taxPaise - discountPaise;

  const { effectiveBudgetPaise, inclusive } = resolveEffectiveCartBudget(budget);
  const remainingBudgetPaise =
    effectiveBudgetPaise !== null ? effectiveBudgetPaise - totalAmountPaise : null;

  return {
    subtotalPaise,
    deliveryFeePaise,
    packagingFeePaise,
    taxPaise,
    discountPaise,
    totalAmountPaise,
    subtotalRupees: paiseToRupees(subtotalPaise),
    deliveryFeeRupees: paiseToRupees(deliveryFeePaise),
    packagingFeeRupees: paiseToRupees(packagingFeePaise),
    taxRupees: paiseToRupees(taxPaise),
    discountRupees: paiseToRupees(discountPaise),
    totalAmountRupees: paiseToRupees(totalAmountPaise),
    effectiveBudgetPaise,
    effectiveBudgetRupees:
      effectiveBudgetPaise !== null ? paiseToRupees(effectiveBudgetPaise) : null,
    effectiveBudgetInclusive: inclusive,
    remainingBudgetPaise,
    remainingBudgetRupees:
      remainingBudgetPaise !== null ? paiseToRupees(remainingBudgetPaise) : null
  };
}

/**
 * Checks whether `totalAmountPaise` satisfies the effective budget constraint.
 */
export function isTotalWithinBudget(
  totalAmountPaise: number,
  effectiveBudgetPaise: number | null,
  inclusive: boolean
): boolean {
  if (effectiveBudgetPaise === null) return true;
  return inclusive
    ? totalAmountPaise <= effectiveBudgetPaise
    : totalAmountPaise < effectiveBudgetPaise;
}

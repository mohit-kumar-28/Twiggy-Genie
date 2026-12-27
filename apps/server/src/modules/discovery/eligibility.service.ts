import {
  isDishCompatibleWithAllergens,
  isDishCompatibleWithDiet,
  paiseToRupees,
  rupeesToPaise,
  type Allergen,
  type City,
  type Diet,
  type EligibilityReason,
  type EligibilityResult
} from "@twiggy-genie/shared";
import type { RestaurantAvailability } from "../availability/restaurantHours.service.js";
import { resolveEffectiveBudgetPair, type BudgetCandidate } from "./effectiveConstraints.service.js";

export interface EligibilityDishInput {
  id: string;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[] | null | undefined;
  pricePaise: number;
  prepMinutes: number;
  rating: number;
  isAvailable: boolean;
}

export interface EligibilityRestaurantInput {
  id: string;
  city: string;
  isOpen: boolean;
}

export interface EligibilityUserProfile {
  diet: Diet;
  allergens: Allergen[];
  defaultBudgetPaise: number | null;
  city: City;
}

export interface EligibilityRequestConstraints {
  city?: City;
  diet?: Diet;
  vegOnly?: boolean;
  jainFriendly?: boolean;
  excludeAllergens?: Allergen[];
  minPriceRupees?: number;
  maxPriceRupees?: number;
  maxPriceInclusive?: boolean;
  maxBudgetRupees?: number;
  minRating?: number;
  minSpice?: number;
  maxSpice?: number;
  maxEtaMinutes?: number;
  maxDistanceKm?: number;
  openOnly?: boolean;
  availableOnly?: boolean;
}

export interface EligibilityDeliveryContext {
  availability: RestaurantAvailability;
  distanceKm: number;
  estimatedDeliveryMinutes: number;
}

/**
 * Intersects mandatory user profile diet with optional request diet filters.
 * Search parameters can narrow, never weaken, saved dietary restrictions.
 */
export function resolveEffectiveDiets(
  profileDiet: Diet,
  constraints: Pick<EligibilityRequestConstraints, "diet" | "vegOnly" | "jainFriendly">
): {
  allowedDiets: Diet[];
  requiresJain: boolean;
} {
  const allowed: Diet[] = [profileDiet];
  if (constraints.diet) allowed.push(constraints.diet);
  if (constraints.vegOnly) allowed.push("veg");
  if (constraints.jainFriendly) allowed.push("jain");

  return {
    allowedDiets: allowed,
    requiresJain: allowed.includes("jain")
  };
}

/**
 * Unions mandatory profile allergens with request-level allergen exclusions.
 */
export function resolveEffectiveAllergens(
  profileAllergens: readonly Allergen[],
  requestAllergens?: readonly Allergen[]
): Allergen[] {
  const combined = new Set<Allergen>(profileAllergens);
  if (requestAllergens) {
    for (const a of requestAllergens) combined.add(a);
  }
  return [...combined];
}

/**
 * Computes the effective upper price limit in paise.
 * When both profile budget and request limit exist, enforces the stricter (lower) limit.
 */
export function resolveEffectiveMaxPricePaise(
  profileBudgetPaise: number | null,
  constraints: Pick<
    EligibilityRequestConstraints,
    "maxPriceRupees" | "maxBudgetRupees" | "maxPriceInclusive"
  >
): { limitPaise: number | null; inclusive: boolean } {
  const candidates: BudgetCandidate[] = [];
  if (profileBudgetPaise !== null) {
    candidates.push({ limitPaise: profileBudgetPaise, inclusive: true });
  }
  const reqInclusive = constraints.maxPriceInclusive ?? true;
  if (constraints.maxBudgetRupees !== undefined) {
    candidates.push({
      limitPaise: rupeesToPaise(constraints.maxBudgetRupees),
      inclusive: reqInclusive
    });
  }
  if (constraints.maxPriceRupees !== undefined) {
    candidates.push({
      limitPaise: rupeesToPaise(constraints.maxPriceRupees),
      inclusive: reqInclusive
    });
  }

  return resolveEffectiveBudgetPair(candidates);
}

/**
 * Centralized eligibility engine shared across restaurant discovery, menu browsing,
 * dish search, recommendations, and future cart/order/MCP validation.
 */
export function evaluateDishEligibility(
  dish: EligibilityDishInput,
  restaurant: EligibilityRestaurantInput,
  userProfile: EligibilityUserProfile,
  constraints: EligibilityRequestConstraints,
  deliveryContext: EligibilityDeliveryContext
): EligibilityResult {
  const reasons: EligibilityReason[] = [];

  // 1. Mandatory safety restrictions (diet + allergens)
  const { allowedDiets } = resolveEffectiveDiets(userProfile.diet, constraints);
  const dietCompatible = allowedDiets.every((d) => isDishCompatibleWithDiet(dish, d));
  if (!dietCompatible) {
    reasons.push({
      code: "DIET_CONFLICT",
      message: `Dish (${dish.vegType}${dish.jainFriendly ? ", Jain-friendly" : ""}) does not satisfy required dietary restrictions.`
    });
  }

  const effectiveAllergens = resolveEffectiveAllergens(
    userProfile.allergens,
    constraints.excludeAllergens
  );
  if (effectiveAllergens.length > 0) {
    if (!Array.isArray(dish.allergens)) {
      reasons.push({
        code: "ALLERGEN_INFORMATION_UNKNOWN",
        message: "Allergen information is unavailable for this dish."
      });
    } else if (!isDishCompatibleWithAllergens(dish, effectiveAllergens)) {
      const conflicts = effectiveAllergens.filter((a) => dish.allergens!.includes(a));
      reasons.push({
        code: "ALLERGEN_CONFLICT",
        message: `Contains restricted allergen(s): ${conflicts.join(", ")}.`
      });
    }
  }

  // 2. Restaurant & dish availability + city match
  const targetCity = constraints.city ?? userProfile.city;
  if (restaurant.city !== targetCity) {
    reasons.push({
      code: "CITY_MISMATCH",
      message: `Restaurant is in ${restaurant.city}, outside delivery city ${targetCity}.`
    });
  }

  if (constraints.openOnly !== false && !deliveryContext.availability.isCurrentlyOpen) {
    reasons.push({
      code: "RESTAURANT_CLOSED",
      message: deliveryContext.availability.reason ?? "Restaurant is currently closed."
    });
  }

  if (constraints.availableOnly !== false && !dish.isAvailable) {
    reasons.push({
      code: "DISH_UNAVAILABLE",
      message: "Dish is currently unavailable."
    });
  }

  // 3. Budget & price constraints
  if (constraints.minPriceRupees !== undefined) {
    const minPaise = rupeesToPaise(constraints.minPriceRupees);
    if (dish.pricePaise < minPaise) {
      reasons.push({
        code: "BUDGET_EXCEEDED",
        message: `Dish price ₹${paiseToRupees(dish.pricePaise)} is below minimum ₹${constraints.minPriceRupees}.`
      });
    }
  }

  const { limitPaise, inclusive } = resolveEffectiveMaxPricePaise(
    userProfile.defaultBudgetPaise,
    constraints
  );
  if (limitPaise !== null) {
    const violates = inclusive ? dish.pricePaise > limitPaise : dish.pricePaise >= limitPaise;
    if (violates) {
      reasons.push({
        code: "BUDGET_EXCEEDED",
        message: `Dish price ₹${paiseToRupees(dish.pricePaise)} exceeds ${inclusive ? "limit" : "strict limit"} of ₹${paiseToRupees(limitPaise)}.`
      });
    }
  }

  // 4. Search preferences (spice, ETA, distance, rating)
  if (constraints.minSpice !== undefined && dish.spiceLevel < constraints.minSpice) {
    reasons.push({
      code: "SPICE_LEVEL_MISMATCH",
      message: `Spice level ${dish.spiceLevel} is below minimum ${constraints.minSpice}.`
    });
  }
  if (constraints.maxSpice !== undefined && dish.spiceLevel > constraints.maxSpice) {
    reasons.push({
      code: "SPICE_LEVEL_MISMATCH",
      message: `Spice level ${dish.spiceLevel} exceeds maximum ${constraints.maxSpice}.`
    });
  }

  if (
    constraints.maxEtaMinutes !== undefined &&
    deliveryContext.estimatedDeliveryMinutes > constraints.maxEtaMinutes
  ) {
    reasons.push({
      code: "ETA_EXCEEDED",
      message: `Estimated delivery (${deliveryContext.estimatedDeliveryMinutes} min) exceeds ${constraints.maxEtaMinutes} min.`
    });
  }

  if (
    constraints.maxDistanceKm !== undefined &&
    deliveryContext.distanceKm > constraints.maxDistanceKm
  ) {
    reasons.push({
      code: "DISTANCE_EXCEEDED",
      message: `Distance (${deliveryContext.distanceKm.toFixed(1)} km) exceeds ${constraints.maxDistanceKm} km.`
    });
  }

  return {
    eligible: reasons.length === 0,
    reasons
  };
}

/**
 * Reusable helper for finding safer/less-spicy alternatives to a selected dish.
 */
export function findLessSpicyAlternatives<T extends EligibilityDishInput>(
  dishes: readonly T[],
  selectedDish: Pick<EligibilityDishInput, "id" | "spiceLevel">
): T[] {
  return dishes
    .filter((d) => d.id !== selectedDish.id && d.spiceLevel < selectedDish.spiceLevel)
    .sort((a, b) => b.spiceLevel - a.spiceLevel || b.rating - a.rating || a.id.localeCompare(b.id));
}

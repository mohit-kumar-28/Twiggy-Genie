import type { PrismaClient } from "@prisma/client";
import {
  paiseToRupees,
  SPICE_LEVEL_LABELS,
  type Allergen,
  type City,
  type Diet,
  type EligibilityReasonCode
} from "@twiggy-genie/shared";
import { NotFoundError } from "../../utils/errors.js";
import { evaluateRestaurantAvailability } from "../availability/restaurantHours.service.js";
import {
  calculateHaversineKm,
  resolveDeliveryLocation,
  roundDistanceKm
} from "../delivery/distance.service.js";
import { calculateDishEta, getDeliverySpeedKmph } from "../delivery/eta.service.js";
import { calculateCartPricing } from "../pricing/pricing.service.js";
import { resolveEffectiveConstraints } from "./effectiveConstraints.service.js";
import {
  evaluateDishEligibility,
  type EligibilityRequestConstraints,
  type EligibilityUserProfile
} from "./eligibility.service.js";
import { computeTextRelevance } from "./ranking.service.js";

export type RecommendationNoResultReason =
  | "NO_OPEN_RESTAURANTS"
  | "NO_MATCHING_DISHES"
  | "DIET_RESTRICTION"
  | "ALLERGEN_RESTRICTION"
  | "BUDGET_RESTRICTION"
  | "ETA_RESTRICTION"
  | "SPICE_RESTRICTION"
  | "LOCATION_UNAVAILABLE";

export type RecommendationSortMode =
  | "relevance"
  | "rating"
  | "price_asc"
  | "price_desc"
  | "eta"
  | "distance"
  | "less_spicy"
  | "most_spicy"
  | "best_value";

export interface AuthoritativeDishRecommendation {
  dishId: string;
  dishName: string;
  restaurantId: string;
  restaurantName: string;
  cuisine: string;
  pricePaise: number;
  estimatedTotalPaise: number;
  rating: number;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  spiceLabel: string;
  allergens: string[];
  prepMinutes: number;
  deliveryEtaMinutes: number;
  distanceKm: number;
  isAvailable: boolean;
  isOpen: boolean;
  canOrderNow: boolean;
  eligibilityStatus: "ELIGIBLE";
  score: number;
}

export interface AuthoritativeRecommendationResult {
  city: City;
  matchingRestaurantCount: number;
  eligibleDishCount: number;
  recommendations: AuthoritativeDishRecommendation[];
  noResultReason: RecommendationNoResultReason | null;
  appliedConstraints: {
    diet: Diet;
    excludeAllergens: Allergen[];
    budgetPaise: number | null;
    budgetInclusive: boolean;
    budgetWasClampedToProfile: boolean;
    maxEtaMinutes?: number;
    minSpice?: number;
    maxSpice?: number;
    openOnly: boolean;
  };
}

export interface AuthoritativeRecommendationInput {
  query?: string;
  city?: City;
  cuisine?: string;
  diet?: Diet;
  vegOnly?: boolean;
  jainFriendly?: boolean;
  excludeAllergens?: readonly string[];
  maxBudgetRupees?: number;
  maxPriceRupees?: number;
  maxPriceInclusive?: boolean;
  minRating?: number;
  minSpice?: number;
  maxSpice?: number;
  maxEtaMinutes?: number;
  maxDistanceKm?: number;
  openOnly?: boolean;
  sortBy?: RecommendationSortMode;
  limit?: number;
  addressId?: string;
  preferVariety?: boolean;
  now?: Date;
}

const GENERIC_QUERY_STOPWORDS = new Set([
  "food",
  "dish",
  "dishes",
  "meal",
  "meals",
  "lunch",
  "dinner",
  "breakfast",
  "snack",
  "snacks",
  "light",
  "something",
  "anything",
  "options",
  "option",
  "khana",
  "item",
  "items",
  "menu",
  "veg",
  "vegetarian",
  "jain",
  "nonveg",
  "non-veg",
  "eggetarian",
  "spicy",
  "mild",
  "cheap",
  "cheapest",
  "best"
]);

function normalizeSearchQuery(rawQuery?: string): string | undefined {
  if (!rawQuery) return undefined;
  const tokens = rawQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 0 && !GENERIC_QUERY_STOPWORDS.has(t));
  if (tokens.length === 0) return undefined;
  return tokens.join(" ");
}

/**
 * Authoritative recommendation pipeline consumed by MCP search_restaurants and
 * discovery flows. Reuses eligibility, availability, distance, ETA, and pricing
 * services without duplicating business rules.
 */
export async function getAuthoritativeRecommendations(
  prisma: PrismaClient,
  userId: string,
  input: AuthoritativeRecommendationInput
): Promise<AuthoritativeRecommendationResult> {
  const now = input.now ?? new Date();
  const openOnly = input.openOnly ?? true;
  const limit = Math.min(25, Math.max(1, input.limit ?? 6));
  const effectiveQuery = normalizeSearchQuery(input.query);

  const profileRow = await prisma.userProfile.findUnique({ where: { userId } });
  if (!profileRow) {
    throw new NotFoundError("User profile not found.");
  }

  const profile: EligibilityUserProfile = {
    diet: profileRow.diet as Diet,
    allergens: profileRow.allergens as Allergen[],
    defaultBudgetPaise: profileRow.defaultBudgetPaise,
    city: profileRow.city as City
  };

  const effective = resolveEffectiveConstraints({
    profile,
    request: {
      city: input.city,
      diet: input.diet,
      vegOnly: input.vegOnly,
      jainFriendly: input.jainFriendly,
      excludeAllergens: input.excludeAllergens,
      maxBudgetRupees: input.maxBudgetRupees,
      maxPriceRupees: input.maxPriceRupees,
      maxPriceInclusive: input.maxPriceInclusive,
      maxEtaMinutes: input.maxEtaMinutes,
      minSpice: input.minSpice,
      maxSpice: input.maxSpice
    }
  });

  const location = await resolveDeliveryLocation(
    prisma,
    userId,
    effective.city,
    input.addressId
  );
  const speedKmph = getDeliverySpeedKmph();

  const dbRestaurants = await prisma.restaurant.findMany({
    where: {
      city: location.city,
      ...(input.cuisine
        ? { cuisine: { equals: input.cuisine, mode: "insensitive" } }
        : {}),
      ...(input.minRating !== undefined ? { rating: { gte: input.minRating } } : {})
    },
    include: { dishes: true }
  });

  const eligibilityConstraints: EligibilityRequestConstraints = {
    city: location.city,
    diet: effective.diet,
    vegOnly: input.vegOnly,
    jainFriendly: input.jainFriendly,
    excludeAllergens: effective.excludeAllergens,
    maxBudgetRupees:
      effective.budgetPaise !== null ? paiseToRupees(effective.budgetPaise) : undefined,
    maxPriceInclusive: effective.budgetInclusive,
    minRating: input.minRating,
    minSpice: effective.minSpice,
    maxSpice: effective.maxSpice,
    maxEtaMinutes: effective.maxEtaMinutes,
    maxDistanceKm: input.maxDistanceKm,
    openOnly,
    availableOnly: true
  };

  let openRestaurantCount = 0;
  let textMatchedDishCount = 0;
  const rejectionCounts = new Map<EligibilityReasonCode, number>();
  const recordRejection = (code: EligibilityReasonCode) => {
    rejectionCounts.set(code, (rejectionCounts.get(code) ?? 0) + 1);
  };

  const candidates: Array<AuthoritativeDishRecommendation & { relevance: number }> = [];
  const matchingRestaurantIds = new Set<string>();
  const seenDishIds = new Set<string>();

  for (const r of dbRestaurants) {
    const availability = evaluateRestaurantAvailability(r, now);
    if (availability.isCurrentlyOpen) {
      openRestaurantCount += 1;
    }
    if (openOnly && !availability.isCurrentlyOpen) {
      continue;
    }

    const rawDistanceKm = calculateHaversineKm(
      location.latitude,
      location.longitude,
      r.lat,
      r.lng
    );
    if (input.maxDistanceKm !== undefined && rawDistanceKm > input.maxDistanceKm) {
      continue;
    }

    const restText = computeTextRelevance(effectiveQuery, r.name, r.cuisine);

    for (const d of r.dishes) {
      if (seenDishIds.has(d.id)) continue;
      const dishText = computeTextRelevance(effectiveQuery, d.name, d.category ?? "");
      if (effectiveQuery && restText === 0 && dishText === 0) {
        continue;
      }
      textMatchedDishCount += 1;

      const eta = calculateDishEta(d.prepMinutes, rawDistanceKm, speedKmph);
      const eligibility = evaluateDishEligibility(d, r, profile, eligibilityConstraints, {
        availability,
        distanceKm: rawDistanceKm,
        estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes
      });

      if (!eligibility.eligible) {
        for (const reason of eligibility.reasons) {
          recordRejection(reason.code);
        }
        continue;
      }

      const pricing = calculateCartPricing(
        [{ unitPricePaise: d.pricePaise, quantity: 1 }],
        {
          profileBudgetPaise: effective.budgetPaise,
          requestBudgetPaise: effective.budgetPaise,
          requestBudgetInclusive: effective.budgetInclusive
        }
      );

      const relevance = Math.max(restText, dishText);
      const valueScore =
        d.rating * 20 - eta.estimatedDeliveryMinutes * 0.5 - d.pricePaise / 5000 + relevance * 0.6;

      seenDishIds.add(d.id);
      matchingRestaurantIds.add(r.id);
      candidates.push({
        dishId: d.id,
        dishName: d.name,
        restaurantId: r.id,
        restaurantName: r.name,
        cuisine: r.cuisine,
        pricePaise: d.pricePaise,
        estimatedTotalPaise: pricing.totalAmountPaise,
        rating: d.rating,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        spiceLabel: SPICE_LEVEL_LABELS[d.spiceLevel] ?? `Level ${d.spiceLevel}`,
        allergens: [...d.allergens],
        prepMinutes: d.prepMinutes,
        deliveryEtaMinutes: eta.estimatedDeliveryMinutes,
        distanceKm: roundDistanceKm(rawDistanceKm),
        isAvailable: d.isAvailable,
        isOpen: availability.isCurrentlyOpen,
        canOrderNow: availability.isCurrentlyOpen && d.isAvailable,
        eligibilityStatus: "ELIGIBLE",
        score: Math.round(valueScore * 100) / 100,
        relevance
      });
    }
  }

  const sortMode = input.sortBy ?? "relevance";
  const sorted = [...candidates].sort((a, b) => {
    switch (sortMode) {
      case "price_asc":
        return a.pricePaise - b.pricePaise || b.rating - a.rating || a.dishId.localeCompare(b.dishId);
      case "price_desc":
        return b.pricePaise - a.pricePaise || b.rating - a.rating || a.dishId.localeCompare(b.dishId);
      case "rating":
        return b.rating - a.rating || a.deliveryEtaMinutes - b.deliveryEtaMinutes || a.dishId.localeCompare(b.dishId);
      case "eta":
      case "distance":
        return a.deliveryEtaMinutes - b.deliveryEtaMinutes || b.rating - a.rating || a.dishId.localeCompare(b.dishId);
      case "less_spicy":
        return a.spiceLevel - b.spiceLevel || b.rating - a.rating || a.dishId.localeCompare(b.dishId);
      case "most_spicy":
        return b.spiceLevel - a.spiceLevel || b.rating - a.rating || a.dishId.localeCompare(b.dishId);
      case "best_value":
      case "relevance":
      default:
        return (
          b.relevance - a.relevance ||
          b.score - a.score ||
          a.deliveryEtaMinutes - b.deliveryEtaMinutes ||
          a.dishId.localeCompare(b.dishId)
        );
    }
  });

  // Promote restaurant variety in relevance/best_value mode without losing top dishes
  let finalOrdered = sorted;
  if (input.preferVariety !== false && (sortMode === "relevance" || sortMode === "best_value")) {
    const firstPerRestaurant: typeof sorted = [];
    const remainder: typeof sorted = [];
    const seenRestaurants = new Set<string>();
    for (const item of sorted) {
      if (!seenRestaurants.has(item.restaurantId)) {
        seenRestaurants.add(item.restaurantId);
        firstPerRestaurant.push(item);
      } else {
        remainder.push(item);
      }
    }
    finalOrdered = [...firstPerRestaurant, ...remainder];
  }

  const recommendations: AuthoritativeDishRecommendation[] = finalOrdered
    .slice(0, limit)
    .map(({ relevance: _rel, ...rest }) => rest);

  let noResultReason: RecommendationNoResultReason | null = null;
  if (recommendations.length === 0) {
    if (openOnly && openRestaurantCount === 0) {
      noResultReason = "NO_OPEN_RESTAURANTS";
    } else if (textMatchedDishCount === 0) {
      noResultReason = "NO_MATCHING_DISHES";
    } else {
      const priority: Array<[EligibilityReasonCode, RecommendationNoResultReason]> = [
        ["ALLERGEN_CONFLICT", "ALLERGEN_RESTRICTION"],
        ["ALLERGEN_INFORMATION_UNKNOWN", "ALLERGEN_RESTRICTION"],
        ["DIET_CONFLICT", "DIET_RESTRICTION"],
        ["BUDGET_EXCEEDED", "BUDGET_RESTRICTION"],
        ["ETA_EXCEEDED", "ETA_RESTRICTION"],
        ["SPICE_LEVEL_MISMATCH", "SPICE_RESTRICTION"]
      ];
      let topReason: RecommendationNoResultReason = "NO_MATCHING_DISHES";
      let topCount = 0;
      for (const [eligCode, mappedReason] of priority) {
        const count = rejectionCounts.get(eligCode) ?? 0;
        if (count > topCount) {
          topCount = count;
          topReason = mappedReason;
        }
      }
      noResultReason = topReason;
    }
  }

  return {
    city: location.city,
    matchingRestaurantCount: matchingRestaurantIds.size,
    eligibleDishCount: sorted.length,
    recommendations,
    noResultReason,
    appliedConstraints: {
      diet: effective.diet,
      excludeAllergens: effective.excludeAllergens,
      budgetPaise: effective.budgetPaise,
      budgetInclusive: effective.budgetInclusive,
      budgetWasClampedToProfile: effective.budgetWasClampedToProfile,
      ...(effective.maxEtaMinutes !== undefined ? { maxEtaMinutes: effective.maxEtaMinutes } : {}),
      ...(effective.minSpice !== undefined ? { minSpice: effective.minSpice } : {}),
      ...(effective.maxSpice !== undefined ? { maxSpice: effective.maxSpice } : {}),
      openOnly
    }
  };
}

import type { PrismaClient } from "@prisma/client";
import {
  ALLERGEN_OPTIONS,
  DIET_OPTIONS,
  paiseToRupees,
  SORT_BY_OPTIONS,
  SPICE_LEVEL_LABELS,
  type Allergen,
  type City,
  type Diet,
  type DishSearchQuery,
  type EligibilityResult,
  type RestaurantDiscoveryQuery,
  type RestaurantMenuQuery
} from "@twiggy-genie/shared";
import { NotFoundError } from "../../utils/errors.js";
import { evaluateRestaurantAvailability } from "../availability/restaurantHours.service.js";
import {
  calculateHaversineKm,
  resolveDeliveryLocation,
  roundDistanceKm
} from "../delivery/distance.service.js";
import { calculateDishEta, getDeliverySpeedKmph } from "../delivery/eta.service.js";
import {
  evaluateDishEligibility,
  type EligibilityRequestConstraints,
  type EligibilityUserProfile
} from "./eligibility.service.js";
import {
  computeTextRelevance,
  paginateArray,
  sortDishes,
  sortRestaurants,
  type PaginationMeta
} from "./ranking.service.js";

export interface DishView {
  id: string;
  restaurantId: string;
  name: string;
  category: string | null;
  price: number;
  pricePaise: number;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  spiceLabel: string;
  allergens: string[];
  prepTimeMinutes: number;
  estimatedDeliveryMinutes: number;
  travelTimeMinutes: number;
  rating: number;
  isAvailable: boolean;
  eligibility: EligibilityResult;
}

export interface RestaurantSummaryView {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  priceBand: number;
  openHours: string;
  closingHours: string;
  isOvernight: boolean;
  isOpen: boolean;
  isTemporarilyClosed: boolean;
  nextOpeningTime: string | null;
  distanceKm: number;
  isApproximateLocation: boolean;
  estimatedDeliveryMinutes: number;
  minimumPrice: number | null;
  matchingDishCount: number;
  availableDietaryCategories: string[];
  matchingDishes: DishView[];
}

export interface RecommendationItem {
  dish: DishView;
  restaurant: {
    id: string;
    name: string;
    cuisine: string;
    city: string;
    rating: number;
    distanceKm: number;
    isOpen: boolean;
  };
  reason: string;
}

export interface RecommendationSection {
  id: string;
  title: string;
  items: RecommendationItem[];
}

async function loadUserProfile(
  prisma: PrismaClient,
  userId: string
): Promise<EligibilityUserProfile> {
  const profile = await prisma.userProfile.findUnique({ where: { userId } });
  if (!profile) {
    throw new NotFoundError("User profile not found.");
  }
  return {
    diet: profile.diet as Diet,
    allergens: profile.allergens as Allergen[],
    defaultBudgetPaise: profile.defaultBudgetPaise,
    city: profile.city as City
  };
}

function getAvailableDietaryCategories(
  dishes: ReadonlyArray<{ vegType: string; jainFriendly: boolean }>
): string[] {
  const cats = new Set<string>();
  for (const d of dishes) {
    cats.add(d.vegType);
    if (d.jainFriendly && d.vegType === "veg") {
      cats.add("jain");
    }
  }
  return [...cats];
}

export async function discoverRestaurants(
  prisma: PrismaClient,
  userId: string,
  query: RestaurantDiscoveryQuery,
  now: Date = new Date()
): Promise<{
  restaurants: RestaurantSummaryView[];
  pagination: PaginationMeta;
  deliveryContext: { city: City; isApproximate: boolean; label: string };
}> {
  const profile = await loadUserProfile(prisma, userId);
  const targetCity = (query.city ?? profile.city) as City;
  const location = await resolveDeliveryLocation(prisma, userId, targetCity, query.addressId);
  const effectiveCity = location.city;
  const speedKmph = getDeliverySpeedKmph();

  const dbRestaurants = await prisma.restaurant.findMany({
    where: {
      city: effectiveCity,
      ...(query.cuisine
        ? { cuisine: { equals: query.cuisine, mode: "insensitive" } }
        : {}),
      ...(query.minRating !== undefined ? { rating: { gte: query.minRating } } : {})
    },
    include: {
      dishes: true
    }
  });

  const constraints: EligibilityRequestConstraints = {
    city: effectiveCity,
    diet: query.diet,
    vegOnly: query.vegOnly,
    jainFriendly: query.jainFriendly,
    excludeAllergens: query.excludeAllergens,
    minPriceRupees: query.minPrice,
    maxPriceRupees: query.maxPrice,
    maxPriceInclusive: query.maxPriceInclusive,
    maxBudgetRupees: query.maxBudget,
    minRating: query.minRating,
    minSpice: query.minSpice,
    maxSpice: query.maxSpice,
    maxEtaMinutes: query.maxEta,
    maxDistanceKm: query.maxDistanceKm,
    openOnly: query.openOnly ?? false,
    availableOnly: true
  };

  const candidates: Array<
    RestaurantSummaryView & {
      relevanceScore: number;
      minimumPricePaise: number;
      isCurrentlyOpen: boolean;
    }
  > = [];

  for (const r of dbRestaurants) {
    const availability = evaluateRestaurantAvailability(r, now);
    if (query.openOnly === true && !availability.isCurrentlyOpen) {
      continue;
    }

    const rawDistanceKm = calculateHaversineKm(
      location.latitude,
      location.longitude,
      r.lat,
      r.lng
    );

    if (query.maxDistanceKm !== undefined && rawDistanceKm > query.maxDistanceKm) {
      continue;
    }

    const restaurantTextScore = computeTextRelevance(query.query, r.name, r.cuisine);
    const matchingDishesWithScore: Array<
      DishView & {
        relevanceScore: number;
        eligible: boolean;
        isCurrentlyOpen: boolean;
        distanceKm: number;
      }
    > = [];

    for (const d of r.dishes) {
      const dishTextScore = computeTextRelevance(query.query, d.name, d.category ?? "");
      if (query.query && restaurantTextScore === 0 && dishTextScore === 0) {
        continue;
      }

      const eta = calculateDishEta(d.prepMinutes, rawDistanceKm, speedKmph);
      const eligibility = evaluateDishEligibility(
        d,
        r,
        profile,
        constraints,
        {
          availability,
          distanceKm: rawDistanceKm,
          estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes
        }
      );

      if (!eligibility.eligible) {
        continue;
      }

      matchingDishesWithScore.push({
        id: d.id,
        restaurantId: d.restaurantId,
        name: d.name,
        category: d.category,
        price: paiseToRupees(d.pricePaise),
        pricePaise: d.pricePaise,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        spiceLabel: SPICE_LEVEL_LABELS[d.spiceLevel] ?? `Level ${d.spiceLevel}`,
        allergens: d.allergens,
        prepTimeMinutes: d.prepMinutes,
        estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes,
        travelTimeMinutes: eta.travelTimeMinutes,
        rating: d.rating,
        isAvailable: d.isAvailable,
        eligibility,
        relevanceScore: Math.max(restaurantTextScore, dishTextScore),
        eligible: eligibility.eligible,
        isCurrentlyOpen: availability.isCurrentlyOpen,
        distanceKm: rawDistanceKm
      });
    }

    if (matchingDishesWithScore.length === 0) {
      continue;
    }

    const sortedMatching = sortDishes(matchingDishesWithScore, "relevance");
    const minPricePaise = Math.min(...sortedMatching.map((d) => d.pricePaise));
    const minEta = Math.min(...sortedMatching.map((d) => d.estimatedDeliveryMinutes));
    const bestScore = Math.max(
      restaurantTextScore,
      ...sortedMatching.map((d) => d.relevanceScore)
    );

    candidates.push({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      rating: r.rating,
      priceBand: r.priceBand,
      openHours: r.openHours,
      closingHours: r.closingHours,
      isOvernight: r.isOvernight,
      isOpen: availability.isCurrentlyOpen,
      isTemporarilyClosed: availability.isTemporarilyClosed,
      nextOpeningTime: availability.nextOpeningTime,
      distanceKm: roundDistanceKm(rawDistanceKm),
      isApproximateLocation: location.isApproximate,
      estimatedDeliveryMinutes: minEta,
      minimumPrice: paiseToRupees(minPricePaise),
      minimumPricePaise: minPricePaise,
      matchingDishCount: sortedMatching.length,
      availableDietaryCategories: getAvailableDietaryCategories(sortedMatching),
      matchingDishes: sortedMatching
        .slice(0, 3)
        .map(({ relevanceScore: _r, eligible: _e, isCurrentlyOpen: _o, distanceKm: _d, ...dish }) => dish),
      relevanceScore: bestScore,
      isCurrentlyOpen: availability.isCurrentlyOpen
    });
  }

  const ranked = sortRestaurants(candidates, query.sortBy, query.sortOrder);
  const { items, pagination } = paginateArray(ranked, query.page, query.limit);

  return {
    restaurants: items.map(
      ({ relevanceScore: _rs, minimumPricePaise: _mp, isCurrentlyOpen: _io, ...rest }) => rest
    ),
    pagination,
    deliveryContext: {
      city: effectiveCity,
      isApproximate: location.isApproximate,
      label: location.label
    }
  };
}

export async function getRestaurantDetails(
  prisma: PrismaClient,
  userId: string,
  restaurantId: string,
  addressId?: string,
  now: Date = new Date()
) {
  const profile = await loadUserProfile(prisma, userId);
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    include: { dishes: true }
  });

  if (!restaurant) {
    throw new NotFoundError("Restaurant not found.");
  }

  const location = await resolveDeliveryLocation(
    prisma,
    userId,
    restaurant.city as City,
    addressId
  );
  const availability = evaluateRestaurantAvailability(restaurant, now);
  const rawDistanceKm = calculateHaversineKm(
    location.latitude,
    location.longitude,
    restaurant.lat,
    restaurant.lng
  );
  const speedKmph = getDeliverySpeedKmph();

  const eligibleDishes: Array<{ pricePaise: number; eta: number; vegType: string; jainFriendly: boolean }> =
    [];

  for (const d of restaurant.dishes) {
    const eta = calculateDishEta(d.prepMinutes, rawDistanceKm, speedKmph);
    const eligibility = evaluateDishEligibility(
      d,
      restaurant,
      profile,
      {
        city: restaurant.city as City,
        openOnly: false,
        availableOnly: true
      },
      {
        availability,
        distanceKm: rawDistanceKm,
        estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes
      }
    );
    if (eligibility.eligible) {
      eligibleDishes.push({
        pricePaise: d.pricePaise,
        eta: eta.estimatedDeliveryMinutes,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly
      });
    }
  }

  const fallbackMinPrep =
    restaurant.dishes.length > 0
      ? Math.min(...restaurant.dishes.map((d) => d.prepMinutes))
      : 15;
  const fallbackEta = calculateDishEta(fallbackMinPrep, rawDistanceKm, speedKmph);

  return {
    id: restaurant.id,
    name: restaurant.name,
    cuisine: restaurant.cuisine,
    city: restaurant.city,
    isOutsideDeliveryCity: restaurant.city !== profile.city,
    rating: restaurant.rating,
    priceBand: restaurant.priceBand,
    openHours: restaurant.openHours,
    openingTime: availability.openingTime,
    closingTime: availability.closingTime,
    isOvernight: availability.isOvernight,
    isOpen: availability.isCurrentlyOpen,
    isTemporarilyClosed: availability.isTemporarilyClosed,
    nextOpeningTime: availability.nextOpeningTime,
    distanceKm: roundDistanceKm(rawDistanceKm),
    isApproximateLocation: location.isApproximate,
    estimatedDeliveryMinutes:
      eligibleDishes.length > 0
        ? Math.min(...eligibleDishes.map((d) => d.eta))
        : fallbackEta.estimatedDeliveryMinutes,
    eligibleMenuItemCount: eligibleDishes.length,
    minimumEligiblePrice:
      eligibleDishes.length > 0
        ? paiseToRupees(Math.min(...eligibleDishes.map((d) => d.pricePaise)))
        : null,
    availableDietaryCategories: getAvailableDietaryCategories(eligibleDishes)
  };
}

export async function getRestaurantMenu(
  prisma: PrismaClient,
  userId: string,
  restaurantId: string,
  query: RestaurantMenuQuery,
  now: Date = new Date()
) {
  const profile = await loadUserProfile(prisma, userId);
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    include: { dishes: true }
  });
  if (!restaurant) {
    throw new NotFoundError("Restaurant not found.");
  }

  const location = await resolveDeliveryLocation(
    prisma,
    userId,
    restaurant.city as City,
    query.addressId
  );
  const availability = evaluateRestaurantAvailability(restaurant, now);
  const rawDistanceKm = calculateHaversineKm(
    location.latitude,
    location.longitude,
    restaurant.lat,
    restaurant.lng
  );
  const speedKmph = getDeliverySpeedKmph();

  const constraints: EligibilityRequestConstraints = {
    city: restaurant.city as City,
    diet: query.diet,
    vegOnly: query.vegOnly,
    jainFriendly: query.jainFriendly,
    excludeAllergens: query.excludeAllergens,
    minPriceRupees: query.minPrice,
    maxPriceRupees: query.maxPrice,
    maxPriceInclusive: query.maxPriceInclusive,
    minRating: query.minRating,
    minSpice: query.minSpice,
    maxSpice: query.maxSpice,
    maxEtaMinutes: query.maxEta,
    openOnly: false,
    availableOnly: query.availableOnly ?? true
  };

  const matched: Array<
    DishView & { relevanceScore: number; eligible: boolean; isCurrentlyOpen: boolean; distanceKm: number }
  > = [];

  for (const d of restaurant.dishes) {
    if (query.category && d.category?.toLowerCase() !== query.category.toLowerCase()) {
      continue;
    }
    if (query.minRating !== undefined && d.rating < query.minRating) {
      continue;
    }

    const textScore = computeTextRelevance(query.query, d.name, d.category ?? "");
    if (query.query && textScore === 0) {
      continue;
    }

    const eta = calculateDishEta(d.prepMinutes, rawDistanceKm, speedKmph);
    const eligibility = evaluateDishEligibility(d, restaurant, profile, constraints, {
      availability,
      distanceKm: rawDistanceKm,
      estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes
    });

    // Never show incompatible dishes when mandatory safety or explicit filters exclude them
    if (!eligibility.eligible) {
      continue;
    }

    matched.push({
      id: d.id,
      restaurantId: d.restaurantId,
      name: d.name,
      category: d.category,
      price: paiseToRupees(d.pricePaise),
      pricePaise: d.pricePaise,
      vegType: d.vegType,
      jainFriendly: d.jainFriendly,
      spiceLevel: d.spiceLevel,
      spiceLabel: SPICE_LEVEL_LABELS[d.spiceLevel] ?? `Level ${d.spiceLevel}`,
      allergens: d.allergens,
      prepTimeMinutes: d.prepMinutes,
      estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes,
      travelTimeMinutes: eta.travelTimeMinutes,
      rating: d.rating,
      isAvailable: d.isAvailable,
      eligibility,
      relevanceScore: textScore,
      eligible: eligibility.eligible,
      isCurrentlyOpen: availability.isCurrentlyOpen,
      distanceKm: rawDistanceKm
    });
  }

  const ranked = sortDishes(matched, query.sortBy, query.sortOrder);
  const { items, pagination } = paginateArray(ranked, query.page, query.limit);

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      cuisine: restaurant.cuisine,
      city: restaurant.city,
      rating: restaurant.rating,
      openHours: restaurant.openHours,
      closingHours: restaurant.closingHours,
      isOvernight: restaurant.isOvernight,
      isOpen: availability.isCurrentlyOpen,
      nextOpeningTime: availability.nextOpeningTime,
      distanceKm: roundDistanceKm(rawDistanceKm)
    },
    dishes: items.map(
      ({ relevanceScore: _r, eligible: _e, isCurrentlyOpen: _o, distanceKm: _d, ...dish }) => dish
    ),
    pagination
  };
}

export async function searchDishes(
  prisma: PrismaClient,
  userId: string,
  query: DishSearchQuery,
  now: Date = new Date()
) {
  const profile = await loadUserProfile(prisma, userId);
  const targetCity = (query.city ?? profile.city) as City;
  const location = await resolveDeliveryLocation(prisma, userId, targetCity, query.addressId);
  const effectiveCity = location.city;
  const speedKmph = getDeliverySpeedKmph();

  const dbRestaurants = await prisma.restaurant.findMany({
    where: {
      city: effectiveCity,
      ...(query.cuisine
        ? { cuisine: { equals: query.cuisine, mode: "insensitive" } }
        : {})
    },
    include: { dishes: true }
  });

  const constraints: EligibilityRequestConstraints = {
    city: effectiveCity,
    diet: query.diet,
    vegOnly: query.vegOnly,
    jainFriendly: query.jainFriendly,
    excludeAllergens: query.excludeAllergens,
    minPriceRupees: query.minPrice,
    maxPriceRupees: query.maxPrice,
    maxPriceInclusive: query.maxPriceInclusive,
    maxBudgetRupees: query.maxBudget,
    minRating: query.minRating,
    minSpice: query.minSpice,
    maxSpice: query.maxSpice,
    maxEtaMinutes: query.maxEta,
    maxDistanceKm: query.maxDistanceKm,
    openOnly: query.openOnly ?? false,
    availableOnly: query.availableOnly ?? true
  };

  const results: Array<
    DishView & {
      restaurant: {
        id: string;
        name: string;
        cuisine: string;
        city: string;
        rating: number;
        isOpen: boolean;
        distanceKm: number;
      };
      relevanceScore: number;
      eligible: boolean;
      isCurrentlyOpen: boolean;
      distanceKm: number;
    }
  > = [];

  for (const r of dbRestaurants) {
    const availability = evaluateRestaurantAvailability(r, now);
    if (query.openOnly === true && !availability.isCurrentlyOpen) {
      continue;
    }

    const rawDistanceKm = calculateHaversineKm(
      location.latitude,
      location.longitude,
      r.lat,
      r.lng
    );
    if (query.maxDistanceKm !== undefined && rawDistanceKm > query.maxDistanceKm) {
      continue;
    }

    for (const d of r.dishes) {
      if (query.minRating !== undefined && Math.max(d.rating, r.rating) < query.minRating) {
        continue;
      }

      const dishScore = computeTextRelevance(query.query, d.name, d.category ?? "");
      const restScore = computeTextRelevance(query.query, r.name, r.cuisine);
      const relevanceScore = Math.max(dishScore, restScore);
      if (query.query && relevanceScore === 0) {
        continue;
      }

      const eta = calculateDishEta(d.prepMinutes, rawDistanceKm, speedKmph);
      const eligibility = evaluateDishEligibility(d, r, profile, constraints, {
        availability,
        distanceKm: rawDistanceKm,
        estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes
      });

      if (!eligibility.eligible) {
        continue;
      }

      results.push({
        id: d.id,
        restaurantId: d.restaurantId,
        name: d.name,
        category: d.category,
        price: paiseToRupees(d.pricePaise),
        pricePaise: d.pricePaise,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        spiceLabel: SPICE_LEVEL_LABELS[d.spiceLevel] ?? `Level ${d.spiceLevel}`,
        allergens: d.allergens,
        prepTimeMinutes: d.prepMinutes,
        estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes,
        travelTimeMinutes: eta.travelTimeMinutes,
        rating: d.rating,
        isAvailable: d.isAvailable,
        eligibility,
        restaurant: {
          id: r.id,
          name: r.name,
          cuisine: r.cuisine,
          city: r.city,
          rating: r.rating,
          isOpen: availability.isCurrentlyOpen,
          distanceKm: roundDistanceKm(rawDistanceKm)
        },
        relevanceScore,
        eligible: eligibility.eligible,
        isCurrentlyOpen: availability.isCurrentlyOpen,
        distanceKm: rawDistanceKm
      });
    }
  }

  const ranked = sortDishes(results, query.sortBy, query.sortOrder);
  const { items, pagination } = paginateArray(ranked, query.page, query.limit);

  return {
    dishes: items.map(
      ({ relevanceScore: _r, eligible: _e, isCurrentlyOpen: _o, distanceKm: _d, ...dish }) => dish
    ),
    pagination,
    deliveryContext: {
      city: effectiveCity,
      isApproximate: location.isApproximate,
      label: location.label
    }
  };
}

export async function getDishDetails(
  prisma: PrismaClient,
  userId: string,
  dishId: string,
  addressId?: string,
  now: Date = new Date()
) {
  const profile = await loadUserProfile(prisma, userId);
  const dish = await prisma.dish.findUnique({
    where: { id: dishId },
    include: { restaurant: true }
  });
  if (!dish) {
    throw new NotFoundError("Dish not found.");
  }

  const location = await resolveDeliveryLocation(
    prisma,
    userId,
    dish.restaurant.city as City,
    addressId
  );
  const availability = evaluateRestaurantAvailability(dish.restaurant, now);
  const rawDistanceKm = calculateHaversineKm(
    location.latitude,
    location.longitude,
    dish.restaurant.lat,
    dish.restaurant.lng
  );
  const eta = calculateDishEta(dish.prepMinutes, rawDistanceKm, getDeliverySpeedKmph());

  const compatibility = evaluateDishEligibility(
    dish,
    dish.restaurant,
    profile,
    { openOnly: false, availableOnly: true },
    {
      availability,
      distanceKm: rawDistanceKm,
      estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes
    }
  );

  return {
    dish: {
      id: dish.id,
      restaurantId: dish.restaurantId,
      name: dish.name,
      category: dish.category,
      price: paiseToRupees(dish.pricePaise),
      pricePaise: dish.pricePaise,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      spiceLevel: dish.spiceLevel,
      spiceLabel: SPICE_LEVEL_LABELS[dish.spiceLevel] ?? `Level ${dish.spiceLevel}`,
      allergens: dish.allergens,
      prepTimeMinutes: dish.prepMinutes,
      estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes,
      travelTimeMinutes: eta.travelTimeMinutes,
      rating: dish.rating,
      isAvailable: dish.isAvailable,
      allergenSafetyNote:
        "Allergen data is sourced from the catalogue; cross-contamination details are not guaranteed."
    },
    restaurant: {
      id: dish.restaurant.id,
      name: dish.restaurant.name,
      cuisine: dish.restaurant.cuisine,
      city: dish.restaurant.city,
      rating: dish.restaurant.rating,
      isOpen: availability.isCurrentlyOpen,
      nextOpeningTime: availability.nextOpeningTime,
      distanceKm: roundDistanceKm(rawDistanceKm)
    },
    compatibility
  };
}

export async function getDiscoveryRecommendations(
  prisma: PrismaClient,
  userId: string,
  options: { city?: City; addressId?: string } = {},
  now: Date = new Date()
): Promise<{ sections: RecommendationSection[] }> {
  const profile = await loadUserProfile(prisma, userId);
  const targetCity = options.city ?? profile.city;
  const searchResult = await searchDishes(
    prisma,
    userId,
    {
      city: targetCity,
      addressId: options.addressId,
      openOnly: true,
      availableOnly: true,
      sortBy: "relevance",
      page: 1,
      limit: 50
    },
    now
  );

  const pool = searchResult.dishes;
  if (pool.length === 0) {
    return { sections: [] };
  }

  const toItem = (d: (typeof pool)[number], reason: string): RecommendationItem => ({
    dish: d,
    restaurant: {
      id: d.restaurant.id,
      name: d.restaurant.name,
      cuisine: d.restaurant.cuisine,
      city: d.restaurant.city,
      rating: d.restaurant.rating,
      distanceKm: d.restaurant.distanceKm,
      isOpen: d.restaurant.isOpen
    },
    reason
  });

  const sections: RecommendationSection[] = [];
  const usedDishIds = new Set<string>();

  const pickUnique = (
    items: typeof pool,
    limit: number,
    reasonFn: (d: (typeof pool)[number]) => string
  ): RecommendationItem[] => {
    const chosen: RecommendationItem[] = [];
    for (const d of items) {
      if (usedDishIds.has(d.id)) continue;
      usedDishIds.add(d.id);
      chosen.push(toItem(d, reasonFn(d)));
      if (chosen.length >= limit) break;
    }
    return chosen;
  };

  sections.push({
    id: "recommended",
    title: "Recommended for You",
    items: pickUnique(pool, 6, (d) =>
      profile.defaultBudgetPaise !== null
        ? `Within your ₹${paiseToRupees(profile.defaultBudgetPaise)} budget`
        : `Rated ${d.rating.toFixed(1)} in ${d.restaurant.city}`
    )
  });

  const quick = [...pool]
    .filter((d) => d.estimatedDeliveryMinutes <= 35)
    .sort((a, b) => a.estimatedDeliveryMinutes - b.estimatedDeliveryMinutes || b.rating - a.rating);
  sections.push({
    id: "quick-delivery",
    title: "Quick Delivery",
    items: pickUnique(quick, 6, (d) => `Ready in approximately ${d.estimatedDeliveryMinutes} minutes`)
  });

  if (profile.defaultBudgetPaise !== null) {
    const budgetPicks = [...pool]
      .filter((d) => d.pricePaise <= profile.defaultBudgetPaise!)
      .sort((a, b) => b.rating - a.rating || a.pricePaise - b.pricePaise);
    sections.push({
      id: "within-budget",
      title: "Within Your Budget",
      items: pickUnique(
        budgetPicks,
        6,
        (d) => `₹${d.price} — within your ₹${paiseToRupees(profile.defaultBudgetPaise!)} budget`
      )
    });
  }

  const topRated = [...pool].sort((a, b) => b.rating - a.rating || a.pricePaise - b.pricePaise);
  sections.push({
    id: "top-rated",
    title: "Top Rated",
    items: pickUnique(topRated, 6, (d) => `Rated ${d.rating.toFixed(1)} stars`)
  });

  const spicy = [...pool]
    .filter((d) => d.spiceLevel >= 4)
    .sort((a, b) => b.spiceLevel - a.spiceLevel || b.rating - a.rating);
  sections.push({
    id: "spicy-picks",
    title: "Spicy Picks",
    items: pickUnique(spicy, 6, (d) => `${d.spiceLabel} (${d.spiceLevel}/5)`)
  });

  if (profile.diet === "jain") {
    const jain = pool.filter((d) => d.jainFriendly);
    sections.push({
      id: "jain-picks",
      title: "Jain-Friendly Picks",
      items: pickUnique(jain, 6, () => "Matches your Jain preference")
    });
  } else if (profile.diet === "veg" || profile.diet === "eggetarian") {
    const veg = pool.filter((d) => d.vegType === "veg");
    sections.push({
      id: "veg-favorites",
      title: "Vegetarian Favorites",
      items: pickUnique(veg, 6, (d) => `Vegetarian dish · ₹${d.price}`)
    });
  }

  return {
    sections: sections.filter((s) => s.items.length > 0)
  };
}

export async function getDiscoveryFilters(
  prisma: PrismaClient,
  userId: string,
  cityParam?: City
) {
  const profile = await loadUserProfile(prisma, userId);
  const targetCity = cityParam ?? profile.city;

  const [restaurants, priceAgg, ratingAgg, spiceRows] = await Promise.all([
    prisma.restaurant.findMany({
      where: { city: targetCity },
      select: { cuisine: true },
      distinct: ["cuisine"],
      orderBy: { cuisine: "asc" }
    }),
    prisma.dish.aggregate({
      where: { restaurant: { city: targetCity } },
      _min: { pricePaise: true },
      _max: { pricePaise: true }
    }),
    prisma.restaurant.aggregate({
      where: { city: targetCity },
      _min: { rating: true },
      _max: { rating: true }
    }),
    prisma.dish.findMany({
      where: { restaurant: { city: targetCity } },
      select: { spiceLevel: true },
      distinct: ["spiceLevel"],
      orderBy: { spiceLevel: "asc" }
    })
  ]);

  return {
    city: targetCity,
    cuisines: restaurants.map((r) => r.cuisine),
    dietaryCategories: DIET_OPTIONS,
    allergens: ALLERGEN_OPTIONS,
    spiceLevels: spiceRows.map((s) => ({
      level: s.spiceLevel,
      label: SPICE_LEVEL_LABELS[s.spiceLevel] ?? `Level ${s.spiceLevel}`
    })),
    priceRange: {
      minRupees:
        priceAgg._min.pricePaise !== null ? paiseToRupees(priceAgg._min.pricePaise) : 0,
      maxRupees:
        priceAgg._max.pricePaise !== null ? paiseToRupees(priceAgg._max.pricePaise) : 0
    },
    ratingRange: {
      min: ratingAgg._min.rating ?? 0,
      max: ratingAgg._max.rating ?? 5
    },
    sortOptions: SORT_BY_OPTIONS
  };
}

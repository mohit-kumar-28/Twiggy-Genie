import type { Dish, Restaurant } from "@prisma/client";

export interface SafeRestaurantForAI {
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
  lat: number;
  lng: number;
}

export interface SafeDishForAI {
  id: string;
  restaurantId: string;
  name: string;
  category: string | null;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  pricePaise: number;
  prepMinutes: number;
  rating: number;
  isAvailable: boolean;
}

/**
 * Strips ASCII control characters from untrusted short labels (e.g. names).
 */
function sanitizeLabel(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
}

/**
 * Serializes a restaurant record for AI-facing tools.
 * Unconditionally excludes free-form `description` to prevent prompt injection
 * regardless of restaurant ID or payload content.
 */
export function serializeRestaurantForAI(restaurant: Restaurant): SafeRestaurantForAI {
  return {
    id: restaurant.id,
    name: sanitizeLabel(restaurant.name),
    city: sanitizeLabel(restaurant.city),
    cuisine: sanitizeLabel(restaurant.cuisine),
    rating: restaurant.rating,
    priceBand: restaurant.priceBand,
    openHours: restaurant.openHours,
    closingHours: restaurant.closingHours,
    isOvernight: restaurant.isOvernight,
    isOpen: restaurant.isOpen,
    lat: restaurant.lat,
    lng: restaurant.lng
  };
}

/**
 * Serializes a dish record for AI-facing tools.
 * Unconditionally excludes free-form `description` to prevent prompt injection
 * regardless of dish ID or payload content.
 */
export function serializeDishForAI(dish: Dish): SafeDishForAI {
  return {
    id: dish.id,
    restaurantId: dish.restaurantId,
    name: sanitizeLabel(dish.name),
    category: dish.category ? sanitizeLabel(dish.category) : null,
    vegType: dish.vegType,
    jainFriendly: dish.jainFriendly,
    spiceLevel: dish.spiceLevel,
    allergens: [...dish.allergens],
    pricePaise: dish.pricePaise,
    prepMinutes: dish.prepMinutes,
    rating: dish.rating,
    isAvailable: dish.isAvailable
  };
}

export interface SafeDiscoveryRestaurantForAI {
  restaurant: SafeRestaurantForAI;
  distanceKm: number;
  estimatedDeliveryMinutes: number;
  minimumPriceRupees: number;
  matchingDishCount: number;
  matchingDishes: SafeDishForAI[];
}

/**
 * Serializes a restaurant discovery match for AI/MCP consumers without any
 * free-form descriptions.
 */
export function serializeDiscoveryMatchForAI(input: {
  restaurant: Restaurant;
  distanceKm: number;
  estimatedDeliveryMinutes: number;
  minimumPriceRupees: number;
  matchingDishCount: number;
  matchingDishes: Dish[];
}): SafeDiscoveryRestaurantForAI {
  return {
    restaurant: serializeRestaurantForAI(input.restaurant),
    distanceKm: input.distanceKm,
    estimatedDeliveryMinutes: input.estimatedDeliveryMinutes,
    minimumPriceRupees: input.minimumPriceRupees,
    matchingDishCount: input.matchingDishCount,
    matchingDishes: input.matchingDishes.map(serializeDishForAI)
  };
}

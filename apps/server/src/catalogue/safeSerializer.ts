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

import type { CartView } from "@twiggy-genie/shared";

/**
 * Serializes a CartView for AI/MCP consumers, stripping any free-form text fields
 * while preserving authoritative pricing, ETA, and validation metadata.
 */
export function serializeCartForAI(cart: CartView) {
  return {
    id: cart.id,
    version: cart.version,
    status: cart.status,
    restaurant: cart.restaurant
      ? {
          id: cart.restaurant.id,
          name: sanitizeLabel(cart.restaurant.name),
          cuisine: sanitizeLabel(cart.restaurant.cuisine),
          city: sanitizeLabel(cart.restaurant.city),
          isOpen: cart.restaurant.isOpen,
          nextOpeningTime: cart.restaurant.nextOpeningTime,
          distanceKm: cart.restaurant.distanceKm
        }
      : null,
    items: cart.items.map((item) => ({
      id: item.id,
      dishId: item.dishId,
      dishName: sanitizeLabel(item.dishName),
      unitPricePaise: item.unitPricePaise,
      quantity: item.quantity,
      lineTotalPaise: item.lineTotalPaise,
      vegType: item.vegType,
      jainFriendly: item.jainFriendly,
      spiceLevel: item.spiceLevel,
      allergens: [...item.allergens]
    })),
    itemCount: cart.itemCount,
    pricing: cart.pricing,
    estimatedDeliveryMinutes: cart.estimatedDeliveryMinutes,
    validation: cart.validation
  };
}

import type { OrderDetailView, OrderPreviewResponse } from "@twiggy-genie/shared";

/**
 * Serializes an OrderPreviewResponse for AI/MCP consumers without exposing
 * raw descriptions or private street addresses.
 */
export function serializeOrderPreviewForAI(preview: OrderPreviewResponse) {
  return {
    confirmation_id: preview.confirmationId,
    expires_at: preview.expiresAt,
    cart_version: preview.cartVersion,
    restaurant: {
      id: preview.restaurant.id,
      name: sanitizeLabel(preview.restaurant.name),
      cuisine: sanitizeLabel(preview.restaurant.cuisine),
      city: sanitizeLabel(preview.restaurant.city)
    },
    items: preview.items.map((item) => ({
      dish_id: item.dishId,
      name: sanitizeLabel(item.name),
      quantity: item.quantity,
      unit_price_paise: item.unitPricePaise,
      line_total_paise: item.lineTotalPaise
    })),
    pricing: preview.pricing,
    budget: preview.budget,
    delivery: {
      city: preview.delivery.city,
      estimated_delivery_minutes: preview.delivery.estimatedDeliveryMinutes,
      is_approximate: preview.delivery.isApproximate
    },
    requires_additional_confirmation: preview.requiresAdditionalConfirmation,
    status: preview.status
  };
}

/**
 * Serializes an OrderDetailView for AI/MCP consumers without exposing
 * private street coordinates or untrusted descriptions.
 */
export function serializeOrderForAI(order: OrderDetailView) {
  return {
    order_id: order.orderId,
    status: order.status,
    restaurant: {
      id: order.restaurant.id,
      name: sanitizeLabel(order.restaurant.name)
    },
    items: order.items.map((i) => ({
      dish_id: i.dishId,
      name: sanitizeLabel(i.name),
      quantity: i.quantity,
      unit_price_paise: i.unitPricePaise,
      line_total_paise: i.lineTotalPaise
    })),
    pricing: order.pricing,
    estimated_delivery_minutes: order.estimatedDeliveryMinutes,
    placed_at: order.placedAt
  };
}

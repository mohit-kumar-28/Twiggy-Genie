import type { CartView } from "@twiggy-genie/shared";
import type { DishView } from "../modules/discovery/discovery.service.js";

export interface McpToolSuccessResult<T extends Record<string, unknown>> {
  [key: string]: unknown;
  content: Array<{ type: "text"; text: string }>;
  structuredContent: T;
}

export function toMcpToolSuccess<T extends Record<string, unknown>>(
  text: string,
  structuredContent: T
): McpToolSuccessResult<T> {
  return {
    content: [{ type: "text", text }],
    structuredContent
  };
}

export function serializeDishForMcp(dish: DishView) {
  return {
    dish_id: dish.id,
    restaurant_id: dish.restaurantId,
    name: dish.name,
    category: dish.category,
    price_paise: dish.pricePaise,
    price_rupees: dish.price,
    veg_type: dish.vegType,
    jain_friendly: dish.jainFriendly,
    spice_level: dish.spiceLevel,
    known_allergens: dish.allergens,
    prep_time_minutes: dish.prepTimeMinutes,
    estimated_delivery_minutes: dish.estimatedDeliveryMinutes,
    is_available: dish.isAvailable,
    eligible: dish.eligibility.eligible
  };
}

export function serializeCartForMcp(cart: CartView) {
  return {
    cart_id: cart.id,
    cart_version: cart.version,
    restaurant: cart.restaurant
      ? {
          restaurant_id: cart.restaurant.id,
          name: cart.restaurant.name,
          city: cart.restaurant.city,
          cuisine: cart.restaurant.cuisine,
          is_open: cart.restaurant.isOpen
        }
      : null,
    items: cart.items.map((item) => ({
      item_id: item.id,
      dish_id: item.dishId,
      name: item.dishName,
      quantity: item.quantity,
      unit_price_paise: item.unitPricePaise,
      line_total_paise: item.lineTotalPaise,
      veg_type: item.vegType,
      jain_friendly: item.jainFriendly,
      spice_level: item.spiceLevel,
      known_allergens: item.allergens
    })),
    item_count: cart.itemCount,
    pricing: {
      subtotal_paise: cart.pricing.subtotalPaise,
      delivery_fee_paise: cart.pricing.deliveryFeePaise,
      packaging_fee_paise: cart.pricing.packagingFeePaise,
      tax_paise: cart.pricing.taxPaise,
      discount_paise: cart.pricing.discountPaise,
      total_amount_paise: cart.pricing.totalAmountPaise,
      total_amount_rupees: cart.pricing.totalAmountRupees
    },
    effective_budget_paise: cart.pricing.effectiveBudgetPaise,
    remaining_budget_paise: cart.pricing.remainingBudgetPaise,
    estimated_delivery_minutes: cart.estimatedDeliveryMinutes,
    is_valid: cart.validation.isValid,
    warnings: cart.validation.warnings.map((w) => ({
      code: w.code,
      message: w.message
    }))
  };
}

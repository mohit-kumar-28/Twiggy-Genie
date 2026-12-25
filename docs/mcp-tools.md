# Twiggy Genie MCP Tools Reference

All eight mandatory tools are defined in `packages/shared/src/mcp/contracts.ts` using strict Zod input schemas (rejecting unknown fields such as `user_id`, `confirmed`, `skip_confirmation`, `force_order`) and typed output schemas. Monetary inputs use **rupees**; internal calculations and authoritative output fields use **integer paise** (`*_paise`) alongside rupee summaries (`*_rupees`).

## 1. `search_restaurants` (`readOnlyHint: true`)
- **Purpose**: Discover eligible restaurants and matching dishes satisfying profile diet, allergens, budget, delivery ETA, and optional filters.
- **Optional Inputs**: `query`, `city`, `cuisine`, `diet`, `veg_only`, `jain_friendly`, `exclude_allergens`, `min_price`, `max_price`, `max_price_inclusive`, `budget`, `min_rating`, `min_spice`, `max_spice`, `max_eta_minutes`, `max_distance_km`, `open_only`, `sort_by`, `page` (default `1`), `limit` (default `10`, max `25`), `address_id`.
- **Output**: `{ success: true, city, restaurants: [{ restaurant_id, name, city, cuisine, rating, is_open, distance_km, estimated_delivery_minutes, minimum_price_paise, matching_dish_count, matching_dishes }], pagination }`.
- **Guardrails**: Profile diet and allergens cannot be weakened; untrusted restaurant descriptions are excluded.

## 2. `get_menu` (`readOnlyHint: true`)
- **Purpose**: Retrieve a restaurant's menu with dish eligibility, allergens, spice levels, prices, and ETA.
- **Required Input**: `restaurant_id`.
- **Optional Inputs**: `query`, `category`, `diet`, `veg_only`, `jain_friendly`, `exclude_allergens`, `min_price`, `max_price`, `max_price_inclusive`, `min_spice`, `max_spice`, `max_eta_minutes`, `available_only`, `sort_by`, `page` (default `1`), `limit` (default `20`, max `50`), `address_id`.
- **Errors**: `RESTAURANT_NOT_FOUND`.

## 3. `add_to_cart` (`readOnlyHint: false`, `destructiveHint: true`)
- **Purpose**: Add dishes or manage the active cart (`operation`: `"add"` default, `"set_quantity"`, `"remove"`, `"substitute"`, `"clear"`, `"replace_cart"`).
- **Simple Add**: `{ "dish_id": "D001", "quantity": 2 }`.
- **Guardrails**: Single-restaurant policy (`CART_RESTAURANT_CONFLICT` unless explicit `replace_cart`), `DIET_CONFLICT`, `ALLERGEN_CONFLICT`, `BUDGET_EXCEEDED` (total payable including fees), `RESTAURANT_CLOSED`, `DISH_UNAVAILABLE`, `ETA_EXCEEDED`.

## 4. `view_cart` (`readOnlyHint: true`)
- **Purpose**: Return current cart items, authoritative pricing (`subtotal_paise`, `total_amount_paise`), `effective_budget_paise`, `remaining_budget_paise`, `estimated_delivery_minutes`, `cart_version`, `is_valid`, and `warnings`. Empty carts succeed cleanly.

## 5. `preview_order` (`readOnlyHint: false`, `destructiveHint: false`)
- **Purpose**: Revalidate cart, pricing, ETA, diet, allergens, budget, and address, returning a single-use `confirmation_id` (`expires_at`, `requires_additional_confirmation`, `status: "AWAITING_CONFIRMATION"`). Never creates an order or clears the cart.
- **Optional Inputs**: `cart_version`, `address_id`.
- **Errors**: `EMPTY_CART`, `CART_CHANGED`, `RESTAURANT_CLOSED`, `DIET_CONFLICT`, `ALLERGEN_CONFLICT`, `BUDGET_EXCEEDED`.

## 6. `place_order` (`readOnlyHint: false`, `destructiveHint: true`)
- **Purpose**: Atomically place an order using a valid `confirmation_id` from `preview_order` after explicit user approval.
- **Required Input**: `confirmation_id`. Optional: `additional_confirmation_id` (required for totals `> ₹2,000`).
- **Errors**: `INVALID_CONFIRMATION`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_ALREADY_USED`, `CONFIRMATION_INVALIDATED`, `ADDITIONAL_CONFIRMATION_REQUIRED`, `ADDITIONAL_CONFIRMATION_INVALID`, `PRICE_CHANGED`, `BUDGET_EXCEEDED`, `RESTAURANT_CLOSED`.

## 7. `track_order` (`readOnlyHint: true`)
- **Purpose**: Return live simulated status (`PLACED`, `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`, `CANCELLED`), `progress_percentage`, `remaining_seconds`, `can_cancel`, and chronological `timeline`.
- **Required Input**: `order_id`. Errors: `ORDER_NOT_FOUND`.

## 8. `cancel_order` (`readOnlyHint: false`, `destructiveHint: true`)
- **Purpose**: Cancel an order in `PLACED` or `ACCEPTED` state at the user's explicit request.
- **Required Input**: `order_id`. Optional: `reason`.
- **Errors**: `ORDER_NOT_FOUND`, `CANCELLATION_NOT_ALLOWED`, `ORDER_ALREADY_DELIVERED`, `ORDER_ALREADY_CANCELLED`.

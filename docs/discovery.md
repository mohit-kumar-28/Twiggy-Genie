# Twiggy Genie Restaurant Discovery & Filtering Architecture

## Overview

The discovery engine powers restaurant browsing, menu filtering, global dish search, and personalized recommendations. All filtering, eligibility, ETA, and ranking logic resides in reusable server services (`apps/server/src/modules/discovery/`) so future MCP tools and the AI ordering assistant share the exact same safety and constraint guarantees.

## Endpoints

All discovery endpoints require authentication (web session cookie or `Authorization: Bearer <token>`):

- `GET /api/restaurants` — Discover restaurants with at least one simultaneously eligible dish.
- `GET /api/restaurants/:restaurantId` — Restaurant details, availability, next opening time, distance, ETA, and eligible menu summary.
- `GET /api/restaurants/:restaurantId/menu` — Filterable, paginated menu for a specific restaurant.
- `GET /api/dishes/search` — Global dish search across restaurants with exact/prefix text relevance.
- `GET /api/dishes/:dishId` — Dish details with explicit compatibility evaluation against the authenticated user's profile.
- `GET /api/discovery/recommendations` — Deterministic recommendation sections (`Recommended for You`, `Quick Delivery`, `Within Your Budget`, `Top Rated`, `Spicy Picks`, `Jain-Friendly Picks`, `Vegetarian Favorites`).
- `GET /api/discovery/filters` — City-scoped filter metadata derived from PostgreSQL records.

## Eligibility & Combined Constraint Matching

`evaluateDishEligibility` (`apps/server/src/modules/discovery/eligibility.service.ts`) enforces:

1. **Mandatory Safety Restrictions**:
   - **Diet**: Profile diet (`veg`, `jain`, `eggetarian`, `nonveg`) is intersected with optional request filters (`diet`, `vegOnly`, `jainFriendly`). Request filters can never weaken saved safety restrictions.
   - **Allergens**: Profile allergens are unioned with `excludeAllergens` (normalized via `normalizeAllergens`). Dishes with missing/unknown allergen metadata are rejected when restrictions apply.
2. **Availability & City**: Checks `CITY_MISMATCH`, `RESTAURANT_CLOSED` (in `Asia/Kolkata`), and `DISH_UNAVAILABLE`.
3. **Budget Policy**: All internal math uses integer paise. When both a saved `defaultBudgetPaise` and a request `maxPrice`/`maxBudget` are provided, the stricter (lower) limit is enforced. Supports inclusive (`maxPriceInclusive=true`, default) and strict exclusive (`maxPriceInclusive=false`, e.g., "under ₹300") limits.
4. **Search Preferences**: Spice level (`0` to `5`, supporting `0` without truthiness bugs), `maxEta`, `maxDistanceKm`, and `minRating`.
5. **Same-Dish Rule**: A restaurant qualifies only if at least one individual dish satisfies every active constraint simultaneously.

## Ranking & Pagination

- `sortBy`: `relevance`, `rating`, `price`, `deliveryTime`, `distance`, `spiceLevel`.
- Default `relevance` ranking prioritizes: currently open restaurants → text match score (exact > prefix > substring) → delivery ETA → rating → price → stable source `id`.
- All filters and ETA checks run before `paginateArray` (`page >= 1`, `limit` 1–50).

## Prompt Injection Protection

- Free-form `description` fields are excluded from AI-facing serializers (`serializeRestaurantForAI`, `serializeDishForAI`, `serializeDiscoveryMatchForAI` in `safeSerializer.ts`) regardless of restaurant ID.
- Web API responses do not execute or interpret catalogue text as dietary rules.

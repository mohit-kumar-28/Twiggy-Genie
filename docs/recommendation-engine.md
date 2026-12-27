# Authoritative Recommendation Engine & Constraint Resolution (Phase 14)

## Overview
Phase 14 centralizes constraint resolution and dish recommendations in:
- `apps/server/src/modules/discovery/effectiveConstraints.service.ts`
- `apps/server/src/modules/discovery/recommendation.service.ts`

```mermaid
flowchart LR
  U[User Profile + Conversation + Cart + Request] --> C[resolveEffectiveConstraints]
  C --> R[getAuthoritativeRecommendations]
  R --> H[evaluateRestaurantAvailability Asia/Kolkata]
  R --> E[evaluateDishEligibility]
  R --> P[calculateCartPricing]
  R --> K[Deterministic Ranking & Variety]
  K --> M[MCP search_restaurants]
```

## Effective Constraint Resolution
1. **Diet**: Strictness ordering `nonveg (1) < eggetarian (2) < veg (3) < jain (4)`. Requests can narrow, never weaken, saved profile diet.
2. **Allergens**: Unions saved profile, conversation, cart, and request allergens via `normalizeAllergens`. Missing allergen arrays are rejected conservatively.
3. **Budget**: `resolveEffectiveBudgetPair` compares integer-paise `(limitPaise, inclusive)` pairs. Lower `limitPaise` wins with its own `inclusive` flag; only equal limits let `inclusive = false` beat `inclusive = true`. A higher non-binding `under ₹700` never converts a ₹500 inclusive profile budget into `< ₹500`.

## Availability & Ranking
- Immediate ordering defaults `open_only` to `true` using `Asia/Kolkata` and an injectable clock.
- `noResultReason` reports evidence-backed codes: `NO_OPEN_RESTAURANTS`, `NO_MATCHING_DISHES`, `DIET_RESTRICTION`, `ALLERGEN_RESTRICTION`, `BUDGET_RESTRICTION`, `ETA_RESTRICTION`, `SPICE_RESTRICTION`, `LOCATION_UNAVAILABLE`.
- Deterministic ranking supports `relevance`, `price_asc`, `price_desc`, `rating`, `eta`, `distance`, `less_spicy`, `most_spicy`, and `best_value`, promoting restaurant variety in `relevance`/`best_value` mode and deduplicating by `dishId`.

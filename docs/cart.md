# Twiggy Genie Cart Architecture & Guardrails

## Overview

Twiggy Genie enforces a **single-active-cart per user** and **single-restaurant-per-cart** policy backed by PostgreSQL transactions and row-level locking (`SELECT ... FOR UPDATE`).

## Endpoints

All cart endpoints require authentication (`tg_session` cookie or `Authorization: Bearer <token>`):

- `GET /api/cart` — Retrieve active cart (creates an empty active cart if none exists) with live authoritative prices, ETA, availability, and validation warnings.
- `POST /api/cart/items` — Add a dish (or merge quantity if already present). Supports `replaceCart: true` for explicit restaurant switching and optional persisted request restrictions (`requestDiet`, `excludeAllergens`, `maxBudget`, `maxBudgetInclusive`, `maxEta`).
- `PATCH /api/cart/items/:itemId` — Update item quantity (`1` to `MAX_CART_ITEM_QUANTITY = 20`).
- `DELETE /api/cart/items/:itemId` — Remove an item (allowed even when the restaurant is closed; clears restaurant & request constraints when cart becomes empty).
- `DELETE /api/cart` — Clear the active cart.
- `POST /api/cart/substitute` — Atomically swap `oldDishId` for `newDishId` inside one transaction.

## Guardrails & Concurrency

1. **Single-Restaurant Policy**: Adding a dish from a different restaurant returns HTTP `409` (`CART_RESTAURANT_CONFLICT`) with `currentRestaurant` and `attemptedRestaurant` details, preserving the existing cart unless `replaceCart: true` is explicitly passed.
2. **Persisted Request Restrictions**: Stricter request-level diet, allergen exclusions, budget, and ETA limits are persisted on `carts` so subsequent cart operations cannot drop them.
3. **Quantity Bounds**: Whole integers `1..20` (`CartQuantitySchema`). Use `DELETE /api/cart/items/:itemId` for removal.
4. **Concurrency & Versioning**: Every mutation locks the active `carts` row (`FOR UPDATE`), increments `version` only on success, and rolls back completely on any guardrail or budget failure.
5. **AI-Safe Serialization**: `serializeCartForAI` (`safeSerializer.ts`) strips free-form descriptions.

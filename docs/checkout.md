# Twiggy Genie Checkout & Order Management

## Overview

Checkout is a two-phase server-enforced workflow:
1. **`POST /api/orders/preview`**: Authoritatively revalidates the active cart, calculates integer-paise pricing and ETA, persists an immutable snapshot + SHA-256 confirmation digest (`order_confirmations`), and returns a raw `confirmationId` with an expiration timestamp (`ORDER_CONFIRMATION_TTL_SECONDS=300`).
2. **`POST /api/orders`**: Validates the `confirmationId` digest, expiration, cart version, current DB prices, diet/allergens, budget, availability, and high-value confirmation (`> ₹2,000`), then atomically creates `Order`, `OrderItem`s, `OrderStatusHistory` (`PLACED`), consumes the confirmation, and clears the cart.

## Endpoints

All endpoints require `requireAuth` (session cookie or `Authorization: Bearer <token>`):

- `POST /api/orders/preview` — Body: `{ addressId?, cartVersion? }` (empty body supported).
- `POST /api/orders` — Body: `{ confirmationId, additionalConfirmationId? }` (`.strict()` schema rejects forged booleans or totals).
- `GET /api/orders` — Paginated order history scoped to `req.auth.userId`.
- `GET /api/orders/:orderId` — Full immutable order details & `statusHistory` (`404` if not owned/found).

## Error Codes

`EMPTY_CART`, `CART_VERSION_MISMATCH`, `CART_CHANGED`, `INVALID_CONFIRMATION`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_ALREADY_USED`, `CONFIRMATION_INVALIDATED`, `ADDITIONAL_CONFIRMATION_REQUIRED`, `ADDITIONAL_CONFIRMATION_INVALID`, `ADDITIONAL_CONFIRMATION_EXPIRED`, `PRICE_CHANGED`, `BUDGET_EXCEEDED`, `DIET_CONFLICT`, `ALLERGEN_CONFLICT`, `ALLERGEN_INFORMATION_UNKNOWN`, `RESTAURANT_CLOSED`, `DISH_UNAVAILABLE`, `ADDRESS_REQUIRED`, `ADDRESS_CHANGED`, `DELIVERY_LOCATION_MISMATCH`, `ETA_EXCEEDED`, `ORDER_NOT_FOUND`.

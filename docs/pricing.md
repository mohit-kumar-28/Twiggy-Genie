# Twiggy Genie Authoritative Pricing Policy

## Integer-Paise Calculation

All monetary calculations are executed server-side in **integer paise** (`1 INR = 100 paise`) by `calculateCartPricing` (`apps/server/src/modules/pricing/pricing.service.ts`). Client-supplied prices, discounts, taxes, or totals are never trusted.

## Pricing Formula

For non-empty carts (`subtotalPaise > 0`):

- `subtotalPaise = sum(dish.pricePaise * item.quantity)`
- `deliveryFeePaise = DELIVERY_FEE_PAISE` (default `0` — dataset specifies no delivery fee)
- `packagingFeePaise = PACKAGING_FEE_PAISE` (default `0` — dataset specifies no packaging fee)
- `taxPaise = round((subtotalPaise * TAX_RATE_BPS) / 10000)` (default `0` — no hidden charges)
- `discountPaise = 0`
- `totalAmountPaise = subtotalPaise + deliveryFeePaise + packagingFeePaise + taxPaise - discountPaise`

## Budget Enforcement

- `effectiveBudgetPaise = min(userProfile.defaultBudgetPaise, cart.requestBudgetPaise)` (when either is set).
- `remainingBudgetPaise = effectiveBudgetPaise - totalAmountPaise`.
- **Inclusive** (`maxBudgetInclusive: true`, default): `totalAmountPaise <= effectiveBudgetPaise`.
- **Strict Exclusive** (`maxBudgetInclusive: false`, e.g., "under ₹300"): `totalAmountPaise < effectiveBudgetPaise`.
- Any mutation whose `totalAmountPaise` violates the effective budget is rejected with HTTP `400` (`BUDGET_EXCEEDED`) and rolled back without incrementing `cart.version`.

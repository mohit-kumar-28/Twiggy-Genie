# High-Value Confirmation Policy (> ₹2,000)

## Security & Consent Requirements

Orders whose authoritative total exceeds **₹2,000** (`HIGH_VALUE_ORDER_THRESHOLD_PAISE_DEFAULT = 200000` paise) require **two distinct explicit user confirmations** after previewing the order:

1. **Order Preview (`preview_order` / `POST /api/orders/preview`)**
   - Creates a single-use SHA-256 `OrderConfirmation` record bound to `userId`, `cartId`, `cartVersion`, itemized snapshot, authoritative pricing, delivery address, effective dietary/allergen constraints, and TTL (`300s`).
   - Conversation moves to `AWAITING_ORDER_CONFIRMATION`.

2. **First Approval (`place_order` step 1)**
   - User approves the order preview (`"Yes, place it"` or clicking **Confirm & Place Order** in [`GenieActionCards.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/genie/GenieActionCards.tsx)).
   - Backend detects `totalAmountPaise > getHighValueThresholdPaise()` (clamped so `HIGH_VALUE_ORDER_THRESHOLD_PAISE` env var cannot weaken ₹2,000).
   - Generates a fresh cryptographically random 32-byte challenge (`additionalChallengeHash`, TTL `120s`) and returns `ADDITIONAL_CONFIRMATION_REQUIRED`.
   - Agent enters `AWAITING_HIGH_VALUE_CONFIRMATION` and UI renders [`HighValueApprovalCard`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/genie/GenieActionCards.tsx) without ever exposing raw confirmation or challenge tokens.

3. **Second Explicit High-Value Approval (`place_order` step 2)**
   - Only when the user provides a separate affirmative approval (`confirmationPolicy.isExplicitApproval`, e.g. `"Yes, confirm"`, `"Yes"`, `"Haan kar do"`, or clicking **Confirm High-Value Order**), `place_order` executes with both confirmation digest and challenge digest.
   - Any ambiguity or modification (`"Actually make it 12"` or `"No"`) resets pending approval cleanly without placing an order.
   - A high-value confirmation **never overrides** the user's saved or request budget cap (`BUDGET_EXCEEDED`), dietary restrictions (`DIET_CONFLICT`), allergen restrictions (`ALLERGEN_CONFLICT`), or closed-restaurant checks (`RESTAURANT_CLOSED`).

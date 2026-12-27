# Deterministic Quantity Resolution & Disambiguation Policy

## Overview

In food-ordering conversations, numerical tokens appear in many non-quantity contexts (budgets, delivery times, spice levels, ordinals, recommendation counts, dish IDs). Relying solely on the LLM to extract cart quantities caused failures such as Intent #5 (`"order 10 paneer biryanis for the office"`), where a model listed dishes instead of calling `add_to_cart` with `quantity: 10`.

[`quantityPolicy.ts`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/server/src/agent/policies/quantityPolicy.ts) provides deterministic quantity extraction and action classification for English and Hinglish inputs.

## Supported Action Types

- `ADD`: `"order 10 paneer biryanis"`, `"add 3 samosas"`, `"ek masala dosa add karo"`
- `SET`: `"make it 2"`, `"set quantity to 4"`, `"isko 3 kar do"`
- `INCREMENT`: `"add two more"`, `"increase by 1"`, `"aur ek add karo"`, `"+2"`
- `DECREMENT`: `"remove one"`, `"decrease by 2"`, `"ek kam kar do"`
- `REMOVE`: `"remove paneer dosa from cart"`, `"hata do"`
- `SUBSTITUTE`: `"replace it with idli"`, `"swap burger for wrap"`

## Number Disambiguation (`stripNonQuantityNumbers`)

Before scanning for cart quantities, non-quantity numbers are stripped:
- Currency & budgets (`₹400`, `Rs. 500`, `under 300`, `500 ke andar`)
- Delivery ETAs & distances (`20 mins`, `30 minutes`, `5 km`)
- Spice levels (`spice level 3`, `spice 2`)
- Catalogue identifiers (`R001`, `D2115`, `O123`)
- Ordinals (`first`, `2nd`, `#1`, `number 2`)
- Recommendation counts (`"Show me 10 dishes"`, `"recommend 3 options"`) unless combined with an order/cart verb

## Bounds & Validation

- Enforces integer quantities in `1..MAX_CART_ITEM_QUANTITY` (`20`, defined in `@twiggy-genie/shared`).
- Deterministically rejects `0`, negative numbers, fractional quantities (e.g. `1.5`), and values above `20` before touching the cart or calling an LLM tool, returning a clear corrective message.

## End-to-End Integration with `agentRunner.ts`

When an actionable order request specifies a valid quantity (such as `quantity: 10`), `agentRunner.ts` pairs MCP restaurant discovery with deterministic high-quantity `add_to_cart` and `preview_order` progression:
- If total cost exceeds the user's strict effective budget (`min(profileBudgetPaise, requestBudgetPaise)`), `add_to_cart` / `preview_order` returns `BUDGET_EXCEEDED`, leaves the cart untouched, and explains the exact cost vs budget gap.
- If budget permits and total exceeds ₹2,000, the flow progresses cleanly into order preview and two-step high-value confirmation.

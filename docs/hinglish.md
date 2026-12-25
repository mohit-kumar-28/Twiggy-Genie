# Hinglish Natural-Language Ordering (Phase 12B)

## Interpretation Pipeline

```mermaid
flowchart TD
  Msg["User Message (EN / Hinglish / HI)"] --> Lang["detectLanguage (en | hinglish | hi)"]
  Msg --> Norm["normalizeHinglishAmounts (teen sau -> 300)"]
  Norm --> Constraints["constraintPolicy (Diet, Allergens, Budget, ETA, Spice)"]
  Msg --> Confirm["confirmationPolicy (haan / haan kar do / nahi / conditional guard)"]
  Constraints --> Mcp["Existing 8+ MCP Tools"]
```

## Supported Features
- **Languages**: `auto`, `en`, `hinglish`, `hi` (Devanagari).
- **Negation-Safe Diet & Allergens**: `"non veg nahi"` -> `veg`; `"anda nahi"` blocks `eggetarian`; `"moongfali"` -> `peanut`; `"doodh"` -> `dairy`; `"dry fruits"` triggers conservative clarification.
- **Budgets & Numbers**: `"300 se kam"` (strict `<`), `"500 tak"` (inclusive `<=`), Hindi numbers `ek`..`dus`, `dedh sau`..`do hazaar`, distinguishing `"kar do"` verb from `"do"` quantity.
- **Verification**: `npm run verify:hinglish` (32 scenarios covered).

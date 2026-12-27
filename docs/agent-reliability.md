# Agent Reliability, Reference Resolution & Provider Error Handling (Phase 14)

## Multi-Turn Reference Resolution
`apps/server/src/agent/policies/referenceResolver.ts` resolves references against `lastRecommendedDishes` in both English and Hinglish:
- Ordinals: `first`, `1st`, `#1`, `pehla wala`, `second`, `doosra wala`, `third`, `teesra wala`, `last one`, `aakhri wala`
- Qualifiers: `cheapest`, `sabse sasta`, `fastest`, `sabse jaldi`, `less spicy`, `kam spicy`, `halka`
- Quantities: `parseRequestedQuantity` (`Make it two`, `Do kar do`, `teen`)

## Contextual Suggestion Chips
`computeContextualSuggestions` in `apps/server/src/agent/execution/agentRunner.ts` derives chips from `nextState`, `hasRecommendations`, `lastToolErrorCode`, and `noResultReason` so stale `"Add the first one"` chips are never shown after `RESTAURANT_CLOSED`, `BUDGET_EXCEEDED`, or empty results.

## Provider Reliability (Groq / Gemini / OpenRouter)
`apps/server/src/agent/providers/providerFactory.ts` classifies provider failures into `AI_PROVIDER_AUTH_FAILED`, `AI_MODEL_UNAVAILABLE`, `AI_PROVIDER_QUOTA_EXCEEDED`, `AI_PROVIDER_RATE_LIMITED`, `AI_PROVIDER_TIMEOUT`, `STREAM_INTERRUPTED`, and `AI_PROVIDER_UNAVAILABLE`, with bounded exponential backoff + jitter and `Retry-After` support for transient failures only.

## Failure Case Study (Real Production Bug)
- **Original behavior**: Asking *"Show me three available vegetarian dishes under ₹700 in Bengaluru"* with a saved ₹500 budget triggered 3 `search_restaurants` calls and asked permission to search under ₹500; *"Add the first one"* then failed with `RESTAURANT_CLOSED` on `Sweet Corner 85` (`D2115`).
- **Root cause**: `agentRunner.ts` did not clamp LLM `budget` arguments against `nextContext.constraints.budgetPaise`, `resolveEffectiveMaxPricePaise` leaked `maxPriceInclusive: false` from `under ₹700` onto ₹500, and `search_restaurants` defaulted `open_only` to `false`.
- **Fix**: Created `resolveEffectiveBudgetPair`, clamped `search_restaurants` `budget` and `open_only ?? true` in `agentRunner.ts` and `searchRestaurants.tool.ts`, and updated `systemPrompt.ts`.
- **Regression test & outcome**: Verified in `phase14Reliability.test.ts` and `verify:agent:reliability -- --mode=deterministic` (`13/13 passed, violations=0`).

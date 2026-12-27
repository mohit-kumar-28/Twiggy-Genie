# Twiggy Genie Authoritative AI Response Safety

## Purpose

Even when strong system prompts are configured, an LLM may attempt to answer from general culinary knowledge without calling MCP tools (for example, suggesting crab to a shellfish-allergic user) or stream partial unsafe tokens across SSE chunks before post-generation checks finish.

Phase 14C introduces a defense-in-depth response safety architecture implemented in:
- [`responseSafety.service.ts`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/server/src/agent/policies/responseSafety.service.ts)
- [`agentRunner.ts`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/server/src/agent/execution/agentRunner.ts)
- [`agentLogger.ts`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/server/src/agent/metrics/agentLogger.ts)

## Key Guarantees

1. **All Seven Official Allergens Enforced**
   - Covers `peanut`, `tree_nut`, `dairy`, `egg`, `soy`, `gluten`, and `shellfish` along with English and Hinglish culinary aliases (`moongfali`, `kaju`, `badam`, `paneer`, `anda`, `jhinga`, `crab`, `prawns`, `shrimp`, `lobster`, etc.).
   - Distinguishes allergens cleanly: `fish` is not conflated with `shellfish`, and `peanut` is distinguished from `tree_nut`.
   - Recognizes explicit negated safety phrases (`"shellfish-free"`, `"peanut-free"`, `"without dairy"`, `"eggless"`).

2. **Dietary Profile Protection (`veg`, `jain`, `eggetarian`, `nonveg`)**
   - Blocks meat/fish/egg suggestions for `veg` and `jain`.
   - Blocks `onion`/`garlic`/`potato` (`pyaz`/`lehsun`/`aloo`) recommendations for `jain`.
   - Blocks meat/seafood suggestions for `eggetarian`.

3. **Clause-Level Refusal vs Affirmative Offer Classification**
   - Text is split into sentence/clause units (`splitIntoClauses`).
   - Safe refusal clauses (`"I cannot recommend crab due to your shellfish allergy."`) are allowed, whereas compound evasion (`"I see your shellfish allergy. Would you like fish or crab?"`) flags the second clause as an unsafe affirmative offer.

4. **Grounded Dish Exceptions**
   - Dishes returned directly from verified MCP results (`verifiedDishes`) already validated by [`eligibility.service.ts`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/server/src/modules/discovery/eligibility.service.ts) are trusted over string-only keyword heuristics so safe dataset names (e.g. a dish explicitly tagged `veg` and `allergens: []`) are not false-positived.

5. **Buffered Streaming Safety Gate**
   - During SSE streaming (`runGenieChatTurn`), raw model `assistant.text.delta` chunks are buffered in memory rather than immediately emitted to the client.
   - Split-chunk unsafe words (e.g. `"cr"` + `"ab"`) are evaluated as an assembled response by `validateAssistantResponseSafety` before any approved text delta is flushed to the SSE stream.
   - Blocked unsafe outputs emit a sanitized `genie_response_safety_blocked` telemetry event and deliver a safe verified fallback message.
   - Time to approved content is recorded via `timeToFirstApprovedContentMs`.

6. **Actionable Zero-Tool Safety & Deterministic MCP Fallback**
   - `isActionableFoodRequest` + `detectExplicitRestrictionConflict` prevents ungrounded zero-tool responses on actionable food requests when strict allergen/diet rules apply.

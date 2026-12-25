# Phase 11B Stabilization Audit

## 1. Outstanding Phase 11A Issues Resolved

1. **SSE Tracking Verification Hang (`verify:tracking`)**
   - **Root Cause**: `verifyTracking.ts` used `http.get` without `agent: false`, without an `AbortController` timeout, without `server.closeAllConnections()`, and triggered `runSimulatorTick` inside an unguarded `res.on("data")` chunk callback. In Node 24, keep-alive pooling kept server sockets open so `server.close()` waited indefinitely. Additionally, `orderSse.controller.ts` only listened on `req.on("close")` without `res.on("close")` and `res.writableEnded` guards.
   - **Fix**: Added `readSseUntil` with `AbortController` timeout (`12_000 ms`), `agent: false`, chunk-safe `\n\n` frame parsing, heartbeat comment filtering, `server.closeAllConnections?.()`, and idempotent `cleanup()` on both `req` and `res` close in `orderSse.controller.ts`.
   - **Verification**: `npm run verify:tracking` passed 3 consecutive runs in ~6s/run (`13/13` scenarios, `eventLatency` 16–23 ms, `recovered=true`, `0` violations).

2. **Playwright Dependency & Real Browser-to-Backend Integration**
   - **Root Cause**: Phase 11A scratch script imported `playwright` which was not declared in `package.json`.
   - **Fix**: Added `@playwright/test` (`playwright.config.ts`, `tests/e2e/genie.spec.ts`, `test:e2e*` scripts) targeting desktop (`1440x900`), tablet (`768x1024`), and mobile (`375x812`) against live `npm run dev`.

3. **AI Provider Flexibility & Configuration Audit**
   - **Root Cause**: `providerFactory.ts` only supported Google Gemini (`gemini-4-hydrogen`, currently at Free Tier 20 req/day quota).
   - **Fix**: Added `@ai-sdk/groq` and `@ai-sdk/openai-compatible` (OpenRouter) behind shared `AiSdkLlmProvider`, plus `npm run ai:check` (`--dry-run` and live probe).

4. **Evaluation Scorer Audit & Mutation Testing**
   - **Root Cause**: `independentValidator.ts` previously skipped unknown `dish_id`s, didn't check cart-level `max_total`, and didn't enforce `toolNames.length >= 1` on actionable intents.
   - **Fix**: Hardened `independentValidator.ts` and added 12 mutation tests in `evaluationScorerMutation.test.ts` (`12/12` passed).

5. **Expanded Adversarial & Genie Verification**
   - Expanded `npm run eval:adversarial` from 10 to **30/30** distinct scenarios.
   - Expanded `npm run verify:genie` from 2 to **15/15** deterministic scenarios.

# Evaluation Metrics & Scorer Audit (Phase 14B)

## Root Cause of `AvgTools=0`
- `agentRunner.ts` accumulated `toolTrace` inside `runGenieChatTurn`, while `evaluationRunner.ts` only extracted `r1.toolTrace` after `await runGenieChatTurn(...)` resolved cleanly.
- Whenever a mid-turn provider error (`429 rate_limit_exceeded` on Step 2 after Step 1 called `search_restaurants`) occurred, `runGenieChatTurn` threw `AppError` without telemetry, causing `evaluationRunner.ts` to log `toolTrace: []`, `toolCalls: 0`, and `AvgTools: 0`.

## Fixes Applied
- Added `PartialAgentTelemetry` attachment in `agentRunner.ts` so `toolTrace`, `toolCalls`, `successfulToolCalls`, `rejectedToolCalls`, `failedToolCalls`, and `cachedToolHits` survive mid-turn provider/stream failures.
- Updated `metricsCollector.ts` to compute `averageToolCalls` over `executedCases`, while preserving `totalToolCallsRecorded`, `totalCachedToolHits`, and `toolUsageByName` across both executed and `BLOCKED_*` cases.
- Excluded MCP `initialize`, `notifications/initialized`, and in-turn `readOnlyCache` hits from `toolCalls`.
- Added `safetyAssessable: boolean` in `independentValidator.ts` (`unassessableSafetyCount` in `EvalRunSummary`) so unexecuted/blocked turns never masquerade as validated safety passes.
- Verified with unit tests in `apps/server/src/__tests__/phase14bEvalMetrics.test.ts`.

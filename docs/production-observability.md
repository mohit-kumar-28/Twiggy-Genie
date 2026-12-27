# Production Observability (Phase 14)

`apps/server/src/agent/metrics/agentLogger.ts` provides structured, sanitized JSON logging for Genie agent execution:
- `genie_tool_completed`: `correlationId`, `tool`, `transportStatus`, `success: true`, `eligibleDishCount`, `durationMs`
- `genie_tool_rejected`: `correlationId`, `tool`, `success: false`, `errorCode`, `durationMs`
- `genie_turn_completed`: `correlationId`, `provider`, `model`, `llmCalls`, `mcpCalls`, `timeToFirstEventMs`, `timeToFirstTokenMs`, `durationMs`, `timedOut`

## Sanitization & Diagnostics
- `sanitizeLogPayload` strips keys matching `/(api[_-]?key|token|secret|password|cookie|authorization|confirmation_?id|address|headers)/i`.
- Set `AGENT_DIAGNOSTICS=true` in non-production environments to include non-sensitive `appliedConstraints` summaries in `genie_tool_completed` logs.

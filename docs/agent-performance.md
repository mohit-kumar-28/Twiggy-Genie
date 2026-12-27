# Agent Performance & Redundant Tool-Call Optimization (Phase 14)

## Optimizations Implemented
1. **Canonical Read-Only Deduplication**: `canonicalizeToolArgs` in `agentRunner.ts` sorts object keys and strips `undefined` values so equivalent read-only MCP calls (`search_restaurants`, `get_menu`, `view_cart`, `track_order`) reuse the in-turn cached result instead of returning an error or repeating DB queries. Cache is cleared on any mutating tool call.
2. **Flat Ranked `eligible_dishes` Payload**: `search_restaurants` returns `eligible_dishes` directly alongside `restaurants`, reducing follow-up `get_menu` or repeated search calls.
3. **Provider Retry Control**: Disabled blind SDK retries (`maxRetries: 0`) in favor of `withBoundedRetry` targeting only transient 429/504/502 errors.

## Measured Deterministic Latency
- `verify:agent:reliability -- --mode=deterministic`: `13/13 passed`, `violations=0`, `avgLatencyMs=20 ms`
- `eval:deterministic` (25 official intents): `25/25 passed`, `violations=0`, `AvgTools=1.32`, `AvgLatency=104 ms`
- Live Groq (`openai/gpt-oss-120b`) latency: `BLOCKED` locally (`GROQ_API_KEY` is configured only in Render, not in local `.env`).

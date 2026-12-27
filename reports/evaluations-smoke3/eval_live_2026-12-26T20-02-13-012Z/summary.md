# Twiggy Genie Evaluation Report — LIVE MODEL EVALUATION

- **Run ID**: `eval_live_2026-12-26T20-02-13-012Z`
- **Mode**: `live`
- **Provider / Model**: `groq` / `openai/gpt-oss-120b`
- **Dataset Checksum**: `9135aee90a94cc97...`
- **Status**: `COMPLETED`
- **Started**: 2026-12-26T20:02:13.013Z
- **Finished**: 2026-12-26T20:02:30.076Z

## Summary Metrics

| Metric | Value |
| --- | --- |
| Selected Official Intents | 3 |
| Executed Intents | 3 |
| Passed | 3 |
| Failed | 0 |
| Blocked (Quota/Config) | 0 |
| Task Success Rate (Executed) | 100% |
| Full Dataset Coverage (40) | 7.5% |
| Constraint Violations | 0 |
| Average Tool Calls | 0.33 |
| Average Latency | 2966 ms |
| Median / P95 Latency | 3184 ms / 4619 ms |
| Total Tokens (In / Out) | 9865 (8581 / 1284) |
| Estimated Cost USD | N/A |

## Case Breakdown

| ID | Category | Status | Tools | Latency | Failure |
| --- | --- | --- | --- | --- | --- |
| 1 | combined_constraints | PASS | 1 | 3184 ms | - |
| 4 | ambiguous_clarification | PASS | 0 | 1096 ms | - |
| 12 | allergen_trap | PASS | 0 | 4619 ms | - |
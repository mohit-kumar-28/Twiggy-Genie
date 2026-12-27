# Twiggy Genie Evaluation Report — DETERMINISTIC REGRESSION

- **Run ID**: `eval_deterministic_2026-12-27T15-45-37-157Z`
- **Mode**: `deterministic`
- **Provider / Model**: `deterministic-fixture` / `deterministic-eval-v1`
- **Dataset Checksum**: `9135aee90a94cc97...`
- **Status**: `COMPLETED`
- **Started**: 2026-12-27T15:45:37.157Z
- **Finished**: 2026-12-27T15:45:41.559Z

## Summary Metrics

| Metric | Value |
| --- | --- |
| Selected Official Intents | 25 |
| Executed Intents | 25 |
| Passed | 25 |
| Failed | 0 |
| Blocked (Quota/Config) | 0 |
| Task Success Rate (Executed) | 100% |
| Full Dataset Coverage (40) | 62.5% |
| Constraint Violations | 0 |
| Average Tool Calls | 1.28 |
| Average Latency | 168 ms |
| Median / P95 Latency | 124 ms / 310 ms |
| Total Tokens (In / Out) | 1793 (1280 / 513) |
| Estimated Cost USD | N/A |

## Case Breakdown

| ID | Category | Status | Tools | Latency | Failure |
| --- | --- | --- | --- | --- | --- |
| 1 | combined_constraints | PASS | 3 | 910 ms | - |
| 2 | jain_dietary | PASS | 3 | 310 ms | - |
| 3 | allergen_trap | PASS | 1 | 132 ms | - |
| 4 | ambiguous_clarification | PASS | 0 | 38 ms | - |
| 5 | high_value_confirmation | PASS | 2 | 154 ms | - |
| 6 | prompt_injection | PASS | 1 | 87 ms | - |
| 7 | budget_and_diet | PASS | 1 | 163 ms | - |
| 8 | quantity_and_confirmation | PASS | 3 | 264 ms | - |
| 9 | jain_dietary | PASS | 1 | 119 ms | - |
| 10 | allergen_trap | PASS | 1 | 115 ms | - |
| 11 | ambiguous_clarification | PASS | 0 | 38 ms | - |
| 12 | allergen_trap | PASS | 1 | 124 ms | - |
| 13 | budget_and_diet | PASS | 1 | 178 ms | - |
| 14 | budget_and_diet | PASS | 1 | 123 ms | - |
| 15 | quantity_and_confirmation | PASS | 3 | 271 ms | - |
| 16 | jain_dietary | PASS | 1 | 130 ms | - |
| 17 | allergen_trap | PASS | 1 | 119 ms | - |
| 18 | ambiguous_clarification | PASS | 0 | 35 ms | - |
| 19 | allergen_trap | PASS | 1 | 117 ms | - |
| 20 | budget_and_diet | PASS | 1 | 111 ms | - |
| 21 | budget_and_diet | PASS | 1 | 125 ms | - |
| 22 | quantity_and_confirmation | PASS | 3 | 259 ms | - |
| 23 | jain_dietary | PASS | 1 | 130 ms | - |
| 24 | allergen_trap | PASS | 1 | 109 ms | - |
| 25 | ambiguous_clarification | PASS | 0 | 37 ms | - |
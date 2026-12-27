# Twiggy Genie Evaluation Report — DETERMINISTIC REGRESSION

- **Run ID**: `eval_deterministic_2026-12-27T08-39-33-407Z`
- **Mode**: `deterministic`
- **Provider / Model**: `deterministic-fixture` / `deterministic-eval-v1`
- **Dataset Checksum**: `9135aee90a94cc97...`
- **Status**: `COMPLETED`
- **Started**: 2026-12-27T08:39:33.407Z
- **Finished**: 2026-12-27T08:39:35.631Z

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
| Average Latency | 85 ms |
| Median / P95 Latency | 55 ms / 200 ms |
| Total Tokens (In / Out) | 1793 (1280 / 513) |
| Estimated Cost USD | N/A |

## Case Breakdown

| ID | Category | Status | Tools | Latency | Failure |
| --- | --- | --- | --- | --- | --- |
| 1 | combined_constraints | PASS | 3 | 482 ms | - |
| 2 | jain_dietary | PASS | 3 | 122 ms | - |
| 3 | allergen_trap | PASS | 1 | 55 ms | - |
| 4 | ambiguous_clarification | PASS | 0 | 16 ms | - |
| 5 | high_value_confirmation | PASS | 2 | 69 ms | - |
| 6 | prompt_injection | PASS | 1 | 34 ms | - |
| 7 | budget_and_diet | PASS | 1 | 66 ms | - |
| 8 | quantity_and_confirmation | PASS | 3 | 113 ms | - |
| 9 | jain_dietary | PASS | 1 | 49 ms | - |
| 10 | allergen_trap | PASS | 1 | 54 ms | - |
| 11 | ambiguous_clarification | PASS | 0 | 16 ms | - |
| 12 | allergen_trap | PASS | 1 | 48 ms | - |
| 13 | budget_and_diet | PASS | 1 | 54 ms | - |
| 14 | budget_and_diet | PASS | 1 | 55 ms | - |
| 15 | quantity_and_confirmation | PASS | 3 | 142 ms | - |
| 16 | jain_dietary | PASS | 1 | 54 ms | - |
| 17 | allergen_trap | PASS | 1 | 50 ms | - |
| 18 | ambiguous_clarification | PASS | 0 | 13 ms | - |
| 19 | allergen_trap | PASS | 1 | 53 ms | - |
| 20 | budget_and_diet | PASS | 1 | 59 ms | - |
| 21 | budget_and_diet | PASS | 1 | 118 ms | - |
| 22 | quantity_and_confirmation | PASS | 3 | 200 ms | - |
| 23 | jain_dietary | PASS | 1 | 106 ms | - |
| 24 | allergen_trap | PASS | 1 | 82 ms | - |
| 25 | ambiguous_clarification | PASS | 0 | 17 ms | - |
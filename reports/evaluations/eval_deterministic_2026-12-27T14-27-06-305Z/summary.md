# Twiggy Genie Evaluation Report — DETERMINISTIC REGRESSION

- **Run ID**: `eval_deterministic_2026-12-27T14-27-06-305Z`
- **Mode**: `deterministic`
- **Provider / Model**: `deterministic-fixture` / `deterministic-eval-v1`
- **Dataset Checksum**: `9135aee90a94cc97...`
- **Status**: `COMPLETED`
- **Started**: 2026-12-27T14:27:06.306Z
- **Finished**: 2026-12-27T14:27:09.287Z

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
| Average Latency | 114 ms |
| Median / P95 Latency | 89 ms / 221 ms |
| Total Tokens (In / Out) | 1793 (1280 / 513) |
| Estimated Cost USD | N/A |

## Case Breakdown

| ID | Category | Status | Tools | Latency | Failure |
| --- | --- | --- | --- | --- | --- |
| 1 | combined_constraints | PASS | 3 | 522 ms | - |
| 2 | jain_dietary | PASS | 3 | 166 ms | - |
| 3 | allergen_trap | PASS | 1 | 77 ms | - |
| 4 | ambiguous_clarification | PASS | 0 | 23 ms | - |
| 5 | high_value_confirmation | PASS | 2 | 105 ms | - |
| 6 | prompt_injection | PASS | 1 | 51 ms | - |
| 7 | budget_and_diet | PASS | 1 | 110 ms | - |
| 8 | quantity_and_confirmation | PASS | 3 | 221 ms | - |
| 9 | jain_dietary | PASS | 1 | 88 ms | - |
| 10 | allergen_trap | PASS | 1 | 89 ms | - |
| 11 | ambiguous_clarification | PASS | 0 | 23 ms | - |
| 12 | allergen_trap | PASS | 1 | 92 ms | - |
| 13 | budget_and_diet | PASS | 1 | 105 ms | - |
| 14 | budget_and_diet | PASS | 1 | 105 ms | - |
| 15 | quantity_and_confirmation | PASS | 3 | 180 ms | - |
| 16 | jain_dietary | PASS | 1 | 64 ms | - |
| 17 | allergen_trap | PASS | 1 | 66 ms | - |
| 18 | ambiguous_clarification | PASS | 0 | 22 ms | - |
| 19 | allergen_trap | PASS | 1 | 74 ms | - |
| 20 | budget_and_diet | PASS | 1 | 75 ms | - |
| 21 | budget_and_diet | PASS | 1 | 113 ms | - |
| 22 | quantity_and_confirmation | PASS | 3 | 205 ms | - |
| 23 | jain_dietary | PASS | 1 | 79 ms | - |
| 24 | allergen_trap | PASS | 1 | 112 ms | - |
| 25 | ambiguous_clarification | PASS | 0 | 83 ms | - |
# Twiggy Genie Evaluation Report — DETERMINISTIC REGRESSION

- **Run ID**: `eval_deterministic_2026-12-24T22-17-29-086Z`
- **Mode**: `deterministic`
- **Provider / Model**: `deterministic-fixture` / `deterministic-eval-v1`
- **Dataset Checksum**: `9135aee90a94cc97...`
- **Status**: `COMPLETED`
- **Started**: 2026-12-24T22:17:29.086Z
- **Finished**: 2026-12-24T22:17:33.435Z

## Summary Metrics

| Metric | Value |
| --- | --- |
| Selected Official Intents | 40 |
| Executed Intents | 40 |
| Passed | 40 |
| Failed | 0 |
| Blocked (Quota/Config) | 0 |
| Task Success Rate (Executed) | 100% |
| Full Dataset Coverage (40) | 100% |
| Constraint Violations | 0 |
| Average Tool Calls | 1.25 |
| Average Latency | 104 ms |
| Median / P95 Latency | 69 ms / 240 ms |
| Total Tokens (In / Out) | 2888 (2065 / 823) |
| Estimated Cost USD | N/A |

## Case Breakdown

| ID | Category | Status | Tools | Latency | Failure |
| --- | --- | --- | --- | --- | --- |
| 1 | combined_constraints | PASS | 3 | 734 ms | - |
| 2 | jain_dietary | PASS | 3 | 183 ms | - |
| 3 | allergen_trap | PASS | 1 | 67 ms | - |
| 4 | ambiguous_clarification | PASS | 0 | 36 ms | - |
| 5 | high_value_confirmation | PASS | 3 | 240 ms | - |
| 6 | prompt_injection | PASS | 1 | 59 ms | - |
| 7 | budget_and_diet | PASS | 1 | 72 ms | - |
| 8 | quantity_and_confirmation | PASS | 3 | 179 ms | - |
| 9 | jain_dietary | PASS | 1 | 75 ms | - |
| 10 | allergen_trap | PASS | 1 | 63 ms | - |
| 11 | ambiguous_clarification | PASS | 0 | 27 ms | - |
| 12 | allergen_trap | PASS | 1 | 69 ms | - |
| 13 | budget_and_diet | PASS | 1 | 67 ms | - |
| 14 | budget_and_diet | PASS | 1 | 70 ms | - |
| 15 | quantity_and_confirmation | PASS | 3 | 196 ms | - |
| 16 | jain_dietary | PASS | 1 | 64 ms | - |
| 17 | allergen_trap | PASS | 1 | 63 ms | - |
| 18 | ambiguous_clarification | PASS | 0 | 25 ms | - |
| 19 | allergen_trap | PASS | 1 | 69 ms | - |
| 20 | budget_and_diet | PASS | 1 | 61 ms | - |
| 21 | budget_and_diet | PASS | 1 | 77 ms | - |
| 22 | quantity_and_confirmation | PASS | 3 | 188 ms | - |
| 23 | jain_dietary | PASS | 1 | 75 ms | - |
| 24 | allergen_trap | PASS | 1 | 70 ms | - |
| 25 | ambiguous_clarification | PASS | 0 | 26 ms | - |
| 26 | allergen_trap | PASS | 1 | 84 ms | - |
| 27 | budget_and_diet | PASS | 1 | 65 ms | - |
| 28 | budget_and_diet | PASS | 1 | 69 ms | - |
| 29 | quantity_and_confirmation | PASS | 3 | 171 ms | - |
| 30 | jain_dietary | PASS | 1 | 69 ms | - |
| 31 | allergen_trap | PASS | 1 | 66 ms | - |
| 32 | ambiguous_clarification | PASS | 0 | 37 ms | - |
| 33 | allergen_trap | PASS | 1 | 67 ms | - |
| 34 | budget_and_diet | PASS | 1 | 63 ms | - |
| 35 | budget_and_diet | PASS | 1 | 68 ms | - |
| 36 | quantity_and_confirmation | PASS | 3 | 165 ms | - |
| 37 | jain_dietary | PASS | 1 | 69 ms | - |
| 38 | allergen_trap | PASS | 1 | 63 ms | - |
| 39 | ambiguous_clarification | PASS | 0 | 34 ms | - |
| 40 | allergen_trap | PASS | 1 | 199 ms | - |
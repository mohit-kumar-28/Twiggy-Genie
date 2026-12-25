# Twiggy Genie Evaluation Framework Guide

## Overview

The evaluation framework in `apps/server/src/evaluations/` executes the 40 official sample user intents (`data/extracted/twiggy_genie_v1/intents.json`) against the real Twiggy Genie HTTP API (`POST /api/eval/token`, `POST /api/genie/conversations`, `POST /api/genie/chat`), remote MCP endpoint (`/mcp`), and PostgreSQL database.

## Execution Modes

| Mode | Command | Description |
| --- | --- | --- |
| `live` | `npm run eval:live` | Executes against the real configured LLM provider (`AI_PROVIDER` / `AI_MODEL`). Counts toward official M6 live evaluation. |
| `deterministic` | `npm exec -w @twiggy-genie/server -- tsx src/evaluations/scripts/runEvaluations.ts --mode=deterministic --all` | Executes against `deterministic-eval-v1` adapter through the exact same HTTP/Agent/MCP/PostgreSQL pipeline for CI and quota-free regression testing. |
| `adversarial` | `npm run eval:adversarial` | Runs 10 supplemental adversarial and safety checks (prompt injection, confirmation replay/expiry, cross-user isolation, budget enforcement). |

## CLI Flags

- `--mode=live|deterministic` — Select execution mode.
- `--all` — Run all 40 official intents (default subset size: 25).
- `--ids=1,2,3` — Run specific official intent IDs.
- `--limit=N` — Limit number of selected intents.
- `--resume=<runId>` — Resume an interrupted or quota-blocked run from `checkpoint.json`.
- `--report=<runId>` — Regenerate `results.json`, `results.csv`, `summary.md`, and `dashboard.html` from an existing run.
- `--validate` — Validate `intents.json` schema and SHA-256 checksum without running intents.

## Generated Artifacts

Each run writes sanitized artifacts under `reports/evaluations/<runId>/`:
- `checkpoint.json` — Per-case checkpoint state for resumable runs.
- `results.json` — Full machine-readable run manifest, summary metrics, and per-case results.
- `results.csv` — Formula-safe CSV export (escapes leading `=`, `+`, `-`, `@`).
- `summary.md` — Markdown report with summary table and case breakdown.
- `dashboard.html` — Standalone dark-themed HTML dashboard.

> Security: Bearer tokens, `GOOGLE_GENERATIVE_AI_API_KEY`, confirmation IDs, and internal secrets are stripped by `reportSanitizer.ts` before writing any report.

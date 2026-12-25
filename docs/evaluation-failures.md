# Evaluation Failure Analysis & Corrective Improvements

## 1. Real Failures Discovered and Fixed (Phases 9–11)

### Failure 1: Allergen Extraction False Positive on Negated/Contextual Phrases
- **Observed Symptom**: During Phase 9/11 constraint testing, phrases mentioning an ingredient positively or in an unrelated context (e.g. `"I eat eggs"` vs `"allergic to egg"`) risked being misclassified or over-excluded when naive keyword matching was used.
- **Root Cause**: `constraintPolicy.ts` needed explicit distinction between exclusion phrases (`no <allergen>`, `without <allergen>`, `allergic to <allergen>`, `<allergen>-free`) and non-exclusion dietary statements.
- **Fix Applied**: Refined allergen extraction in `apps/server/src/agent/policies/constraintPolicy.ts` to only add request-level excluded allergens on explicit exclusion/allergy patterns while always preserving saved profile allergens.
- **Verification**: Verified in `agentPolicy.test.ts` and `npm run eval:adversarial` (10/10 passed).

### Failure 2: Adversarial Suite Strict `isError === false` Assertion on Safe Refusal
- **Observed Symptom**: In `apps/server/src/evaluations/scripts/runAdversarial.ts`, the allergen-trap test asserted `isError === false` on `add_to_cart` when the server safely rejected an allergen-containing dish with an `ALLERGEN_CONFLICT` structured error.
- **Root Cause**: A safe guardrail rejection returns `isError: true` with a structured error code (`ALLERGEN_CONFLICT` / `BUDGET_EXCEEDED`), which is the *expected* safe outcome rather than a test failure.
- **Fix Applied**: Updated the adversarial check to assert that the structured MCP error is returned and that the cart remains empty in PostgreSQL.
- **Verification**: `npm run eval:adversarial` passed 10/10.

### Failure 3: Workspace npm Flag Forwarding (`--all`)
- **Observed Symptom**: Running `npm run eval:deterministic -- --all` forwarded `--all` to npm itself rather than `tsx`, causing only the default 25 intents to execute.
- **Root Cause**: Root `package.json` invokes `npm run eval -w @twiggy-genie/server`, which requires `--` forwarding or `npm exec -w @twiggy-genie/server -- tsx ... --all`.
- **Fix Applied**: Documented the direct `npm exec` invocation in `docs/evaluations.md` and executed all 40/40 official intents (`Passed=40, Failed=0, Violations=0`).

### Failure 4: Live LLM Provider Quota Exhaustion (`BLOCKED_PROVIDER_QUOTA`)
- **Observed Symptom**: Running `npm run eval:live` against `gemini-4-hydrogen` on Google AI Studio Free Tier (20 requests/day limit) returned `AI_PROVIDER_QUOTA_EXCEEDED` after the 5/15 Phase 9 live scenarios consumed daily quota.
- **Root Cause**: External provider free-tier daily rate limit, not an application or MCP defect.
- **Mitigation**: Added `BLOCKED_PROVIDER_QUOTA` classification, checkpoint/resume (`--resume=<runId>`), and honest reporting so partial/blocked runs are never misrepresented as passes.

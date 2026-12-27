# Twiggy Genie

Six-city food delivery service with a Commerce API, remote MCP server, and web ordering assistant.

## Supported Cities

`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`

## Local Development

1. Copy `.env.example` to `.env` and configure `DATABASE_URL` (local PostgreSQL runs on port `5434` via `scripts/pg-local.ps1`, or port `5432` via `docker compose up -d`).
2. Install dependencies and apply migrations:
   ```powershell
   npm install
   npm run db:generate
   npm run db:migrate:deploy
   npm run db:seed
   npm run db:verify
   ```
3. Start the backend (`http://localhost:4000`) and frontend (`http://localhost:5173`):
   ```powershell
   npm run dev
   ```

## Evaluation Token API (`POST /api/eval/token`)

Automated evaluations can obtain an isolated bearer token for a fresh evaluation user without prior registration:

### curl

```bash
curl -s -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

### Windows PowerShell

```powershell
$body = @{
    diet = "veg"
    allergens = @("peanut")
    city = "Bengaluru"
    budget = 500
} | ConvertTo-Json

$response = Invoke-RestMethod `
    -Uri "http://localhost:4000/api/eval/token" `
    -Method Post `
    -ContentType "application/json" `
    -Body $body

$token = $response.token
```

Use the returned token in subsequent authenticated requests:

```http
Authorization: Bearer <token>
```

## MCP Evaluation Quick Start

- **MCP Endpoint**: `http://localhost:4000/mcp` (Streamable HTTP)
- **Authentication**: `Authorization: Bearer <token>` (obtained from `POST /api/eval/token` or `/settings/tokens`)
- **Official SDK / Inspector Verification**:
  ```powershell
  npm run mcp:smoke
  npm run verify:mcp
  ```
  Or connect with the Official MCP Inspector (`npx @modelcontextprotocol/inspector`) using **Streamable HTTP**, URL `http://localhost:4000/mcp`, and header `Authorization: Bearer <token>`.

### Registered Mandatory Tools
1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

### Recommended Ordering Sequence
1. Call `search_restaurants` to discover open restaurants and eligible dishes (`restaurant_id`, `dish_id`) matching your profile.
2. Call `get_menu` with the selected `restaurant_id` to inspect current dishes and availability.
3. Call `add_to_cart` with `{ "dish_id": "<returned-dish-id>", "quantity": 1 }`.
4. Call `view_cart` to verify items, authoritative pricing, and remaining budget.
5. Call `preview_order` to obtain a single-use `confirmation_id`.
6. Present the preview to the user and obtain explicit approval.
7. Call `place_order` with `{ "confirmation_id": "<returned-confirmation-id>" }` (for totals `> ₹2,000`, present the `ADDITIONAL_CONFIRMATION_REQUIRED` challenge and submit `additional_confirmation_id` after separate user approval).
8. Call `track_order` with `{ "order_id": "<returned-order-id>" }` to monitor lifecycle transitions.
9. Call `cancel_order` with `{ "order_id": "<returned-order-id>" }` while status is `PLACED` or `ACCEPTED`.

### Troubleshooting
- **HTTP 401 / Invalid bearer token**: Ensure `Authorization: Bearer <token>` is set and the token is neither expired nor revoked (cookies do not authorize `/mcp`).
- **Invalid MCP initialization / protocol**: Send `POST /mcp` with `Accept: application/json, text/event-stream` and `initialize` JSON-RPC request.
- **Invalid tool arguments**: Input schemas reject unknown fields (`user_id`, `confirmed`, etc.) and invalid types.
- **Closed restaurants / Expired confirmations / Additional confirmation required**: Handle `RESTAURANT_CLOSED`, `CONFIRMATION_EXPIRED` (re-run `preview_order`), and `ADDITIONAL_CONFIRMATION_REQUIRED` gracefully.

## Evaluation Results

> **M6 Official Live Evaluation Status**: **Targeted Live Verification Passed (`2/2` Intents #3 & #5, `0` Violations); Full 25-Intent Re-run Blocked by Groq Daily RPD Quota**.
> Phase 14B recovered Groq `openai/gpt-oss-120b` from `1/25` (`4%`) to `21/23` executed (`91.3%`, `#24`/`#25` quota-blocked). Phase 14C verified live fixes for `#3` (allergen safety interception) and `#5` (`qty=10` + budget guardrail) at `2/2` (`100%`, `0` violations). Live Groq daily request cap (`100` RPD; `~2` remaining after targeted probe) prevents a fresh 25-intent sweep until reset (`~22h48m`), while offline deterministic (`25/25`, `100%`, `0` violations) and adversarial (`60/60`) verification pass cleanly.

| Evaluation Run | Mode | Scope | Passed | Failed | Blocked | Constraint Violations | Avg Tool Calls | Avg Latency | Cost / Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `eval_live_2026-12-26T19-42-34-411Z` | `live` | 25 official intents (`openai/gpt-oss-120b`) | 1 | 24 | 0 | 0 | 0 | 9043 ms | Preserved Phase 14B baseline (`429` TPM / token bloat) |
| `eval_live_2026-12-27T07-21-45-908Z` | `live` | 23 / 25 executed (`openai/gpt-oss-120b`) | **21** | 2 (`#3`, `#5`) | 2 (`#24`, `#25`) | 1 | 0.91 | 2026 ms | Phase 14B recovery (`91.3%` executed, P95 `3264 ms`, `65,625` tok) |
| `eval_live_2026-12-27T09-10-38-936Z` | `live` | Intents `#3` & `#5` (`openai/gpt-oss-120b`) | **2** | 0 | 0 | **0** | 1.5 | 1904 ms | Phase 14C targeted live recovery (`4,229` tok) |
| `eval_deterministic_2026-12-27T14-27-06-305Z` | `deterministic` | 25 official intents | **25** | 0 | 0 | **0** | 1.28 | 114 ms | `deterministic-eval-v1` via HTTP + MCP + PostgreSQL |
| `npm run eval:adversarial` | `deterministic` | 60 adversarial safety checks | **60** | 0 | 0 | **0** | — | — | Allergen, diet, budget, quantity, > ₹2,000, hours, injection |

### Representative Failure Discovered & Fixed
- **Allergen extraction false-positive & strict refusal check**: During Phase 9/11 testing, positive/contextual mentions (e.g. `"I eat eggs"`) risked over-exclusion in `constraintPolicy.ts`, and `runAdversarial.ts` initially asserted `isError === false` on a safe `ALLERGEN_CONFLICT` rejection. Both were fixed and verified (`10/10` adversarial pass). See [docs/evaluation-failures.md](docs/evaluation-failures.md).

### Running & Inspecting Evaluations
- Validate dataset schema & checksum: `npm run eval:validate`
- Run all 40 official intents (deterministic regression): `npm exec -w @twiggy-genie/server -- tsx src/evaluations/scripts/runEvaluations.ts --mode=deterministic --all`
- Run live official evaluation (requires active LLM quota): `npm run eval:live`
- Resume an interrupted/quota-blocked run: `npm run eval:resume -- --resume=<runId>`
- Run supplemental adversarial suite: `npm run eval:adversarial`
- Generated reports (`results.json`, `results.csv`, `summary.md`, `dashboard.html`) are written to `reports/evaluations/<runId>/`.

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — Monorepo & system architecture overview
- [docs/dataset.md](docs/dataset.md) — Dataset inspection, field mappings, and prompt-injection notes
- [docs/database.md](docs/database.md) — Relational schema, ER diagram, indexes, and constraints
- [docs/authentication.md](docs/authentication.md) — Sessions, Argon2id, bearer tokens, profiles, and addresses
- [docs/discovery.md](docs/discovery.md) — Restaurant discovery, menu browsing, eligibility, and ranking
- [docs/delivery-eta.md](docs/delivery-eta.md) — Haversine distance, `DELIVERY_SPEED_KMPH=20` ETA, and IST/overnight hours
- [docs/cart.md](docs/cart.md) — Single-restaurant cart, guardrails, and concurrency controls
- [docs/pricing.md](docs/pricing.md) — Integer-paise authoritative pricing and budget policy
- [docs/checkout.md](docs/checkout.md) — Order preview, placement, history, and error codes
- [docs/confirmation-security.md](docs/confirmation-security.md) — Confirmation binding, expiration, and high-value consent
- [docs/order-lifecycle.md](docs/order-lifecycle.md) — Order state machine, simulator timing, concurrency, and restart recovery
- [docs/realtime-tracking.md](docs/realtime-tracking.md) — Tracking/cancel APIs, SSE streaming, `Last-Event-ID`, and polling fallback
- [docs/mcp-server.md](docs/mcp-server.md) — Remote MCP Streamable HTTP server architecture
- [docs/mcp-tools.md](docs/mcp-tools.md) — Detailed reference for all eight MCP tools
- [docs/mcp-client-setup.md](docs/mcp-client-setup.md) — Inspector, Cursor, and SDK client setup
- [docs/mcp-security.md](docs/mcp-security.md) — MCP context isolation, guardrails, and prompt-injection defense
- [docs/genie-agent.md](docs/genie-agent.md) — Genie AI agent architecture, MCP bridge, and conversation state machine
- [docs/agent-safety.md](docs/agent-safety.md) — Deterministic confirmation policy, credential protection, and safety guardrails
- [docs/agent-intents.md](docs/agent-intents.md) — Analysis of the 40 official sample user intents
- [docs/evaluation-dataset.md](docs/evaluation-dataset.md) — Complete mapping of all 40 official intents
- [docs/evaluations.md](docs/evaluations.md) — Evaluation runner CLI, modes, and report artifacts
- [docs/evaluation-methodology.md](docs/evaluation-methodology.md) — End-to-end evaluation pipeline and failure taxonomy
- [docs/evaluation-failures.md](docs/evaluation-failures.md) — Failure analysis and corrective improvements
- [docs/evaluation-scorer-audit.md](docs/evaluation-scorer-audit.md) — Independent scorer audit and mutation testing
- [docs/ai-provider-setup.md](docs/ai-provider-setup.md) — Google Gemini, Groq, and OpenRouter configuration
- [docs/mcp-inspector-verification.md](docs/mcp-inspector-verification.md) — Independent MCP Inspector verification
- [docs/stabilization-audit.md](docs/stabilization-audit.md) — Phase 11B stabilization audit and fixes
- [docs/bonus-features.md](docs/bonus-features.md) — Phase 12 bonus features overview & verification
- [docs/preference-memory.md](docs/preference-memory.md) — Personalized preference memory & safe reorder
- [docs/hinglish.md](docs/hinglish.md) — Hinglish natural-language ordering
- [docs/voice-ordering.md](docs/voice-ordering.md) — Browser voice ordering & safety
- [docs/group-ordering.md](docs/group-ordering.md) — Collaborative group ordering & SSE sync
- [docs/contextual-recommendations.md](docs/contextual-recommendations.md) — IST meal-period & Open-Meteo weather suggestions
- [docs/bonus-demo-script.md](docs/bonus-demo-script.md) — Bonus feature demonstration guide
- [docs/render-deployment.md](docs/render-deployment.md) — Render Web Service & Neon production deployment guide
- [docs/vercel-render-integration.md](docs/vercel-render-integration.md) — Vercel reverse proxy, SPA routing & Render integration
- [docs/genie-web.md](docs/genie-web.md) — Genie 3-column chat UI, responsive drawers, live cart, and inline tracking
- [docs/genie-streaming.md](docs/genie-streaming.md) — Fetch-SSE streaming endpoint, event contracts, and sanitization
- [docs/phase14c-safety-audit.md](docs/phase14c-safety-audit.md) — Phase 14C root-cause audit for Intents #3, #5, and #24–#25
- [docs/response-safety.md](docs/response-safety.md) — Clause-level allergen/diet response safety and buffered SSE gating
- [docs/quantity-resolution.md](docs/quantity-resolution.md) — English/Hinglish quantity parsing, disambiguation, and bounds enforcement
- [docs/high-value-confirmation.md](docs/high-value-confirmation.md) — Two-step confirmation policy for orders above ₹2,000
- [docs/live-evaluation-final.md](docs/live-evaluation-final.md) — Preserved live, targeted live recovery, and deterministic eval metrics
- [docs/phase14c-verification.md](docs/phase14c-verification.md) — Phase 14C Mermaid diagrams and 5-viewport Playwright safety verification
- [docs/phase15-ui-audit.md](docs/phase15-ui-audit.md) — Phase 15 baseline visual & UX audit
- [docs/design-system.md](docs/design-system.md) — Semantic CSS tokens, light/dark themes, and self-hosted typography
- [docs/frontend-components.md](docs/frontend-components.md) — Shared UI primitives (`ui/`, `brand/`, `CommerceBadges`) and commerce patterns
- [docs/image-assets.md](docs/image-assets.md) — 23 curated local `.jpg`/`.svg` food assets and diet-safe resolution rules
- [docs/responsive-design.md](docs/responsive-design.md) — 13-viewport responsive architecture, mobile bottom bar, and drawers
- [docs/accessibility.md](docs/accessibility.md) — WCAG 2.2 AA compliance, contrast fixes, and `@axe-core/playwright` audits
- [docs/frontend-performance.md](docs/frontend-performance.md) — Bundle splits, font self-hosting, and `PerformanceNavigationTiming` metrics
- [docs/phase15-verification.md](docs/phase15-verification.md) — Phase 15 12-journey E2E, a11y, responsive, and full regression results
- [PROGRESS.md](PROGRESS.md) — Milestones M1–M6, guardrails G1–G3, and phase status

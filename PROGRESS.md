# Twiggy Genie — Progress & Milestones

## Current Phase
- **Phase 15 — Complete Premium UI/UX Redesign (15A–15L)**: Redesigned the full `apps/web` consumer experience with semantic light/dark design tokens, self-hosted fonts (`Plus Jakarta Sans` + `Inter`), `TwiggyBrand`, unified UI primitives (`components/ui/`), single-row header + mobile bottom nav + account dropdown, `23` curated local `.jpg`/`.svg` food assets, and redesigned landing, auth, onboarding, discovery, search, menu, Genie chat, cart, checkout, tracking, group ordering, preferences, and MCP token pages. Verified WCAG 2.2 AA (`0` axe-core violations), `13` responsive viewports (`0` overflow), `40` curated screenshots (`12` journeys), and full workspace regressions (`143/143` unit/integration tests + `18/18` domain/eval scripts). Kept local only (no commit, push, or deploy).

## Milestones (M1–M6)
- **M1 — Foundation, Schema & Dataset Inspection**: Monorepo (`packages/shared`, `apps/server`, `apps/web`), PostgreSQL + Prisma schema/migrations, `GET /health`, dataset download & inspection (`docs/dataset.md`), CI, and reserved endpoints (`/mcp`). *(Phase 1 — Complete)*
- **M2 — Database Design, Seeding, Discovery, Cart & Checkout**:
  - *Phase 2 Complete*: Full relational schema, incremental migration `20261223172845_phase2_core_models`, transactional idempotent seeding (`120` restaurants, `3,000` dishes, `6` cities), `db:verify`, AI-safe catalogue serializer, and [docs/database.md](docs/database.md).
  - *Phase 4 Complete*: Restaurant discovery, menu browsing, global dish search, recommendations, filters, centralized eligibility engine, IST/overnight availability, Haversine distance & ETA, `npm run verify:discovery`, [docs/discovery.md](docs/discovery.md), and [docs/delivery-eta.md](docs/delivery-eta.md).
  - *Phase 5 Complete*: Incremental migration `20261223221355_phase5_cart_constraints`, authoritative integer-paise pricing ([docs/pricing.md](docs/pricing.md)), row-locked transactional cart APIs, single-restaurant conflict handling, persisted request restrictions, `npm run verify:cart`, [docs/cart.md](docs/cart.md), and [ARCHITECTURE.md](ARCHITECTURE.md).
  - *Phase 6 Complete*: Incremental migration `20261224074600_phase6_checkout_and_orders`, `POST /api/orders/preview`, `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:orderId`, single-use SHA-256 confirmation digests, `ORDER_CONFIRMATION_TTL_SECONDS=300`, two-step high-value confirmation (`> ₹2,000`), immutable `Order`/`OrderItem`/`OrderStatusHistory` (`PLACED`), frontend `/checkout`, `HighValueConfirmationDialog`, `/orders/:orderId/success`, `/orders`, `/orders/:orderId`, `npm run verify:checkout`, [docs/checkout.md](docs/checkout.md), and [docs/confirmation-security.md](docs/confirmation-security.md).
  - *Phase 7 Complete*: Incremental migration `20261224081500_phase7_order_lifecycle`, centralized `orderStateMachine.service.ts`, database-backed `orderSimulator.ts` (`FOR UPDATE SKIP LOCKED`, `demo`/`eta` modes, restart catch-up), `GET /api/orders/:orderId/track`, `POST /api/orders/:orderId/cancel`, `GET /api/orders?scope=active`, SSE streams (`/api/orders/events`, `/api/orders/:orderId/events`) with `Last-Event-ID` replay, frontend `/orders/:orderId/track`, `useOrderTracking`, `CancelOrderDialog`, `DeliveryVisual`, `OrderNotifications`, `npm run verify:tracking`, [docs/order-lifecycle.md](docs/order-lifecycle.md), and [docs/realtime-tracking.md](docs/realtime-tracking.md).
- **M3 — Remote MCP Server (`/mcp`)**: Implemented over stateless Streamable HTTP (`@modelcontextprotocol/sdk` `1.32.3`) with Bearer-only auth, Origin/payload/rate-limit guards, all 8 mandatory tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`), `npm run mcp:smoke`, `npm run verify:mcp` (25/25 scenarios), `/settings/tokens` MCP UI, and docs (`docs/mcp-*.md`). *(Phase 8 — Complete)*
- **M4 — Web Ordering Assistant**:
  - *Phase 3 Complete*: Auth & onboarding UI (`/`, `/register`, `/login`, `/profile`, `/addresses`, `/settings/tokens`) with cookie-based `AuthContext`.
  - *Phase 9 Complete*: Genie AI conversational backend (`POST /api/genie/chat`, `POST/GET/DELETE /api/genie/conversations`), incremental migration `20261224150000_phase9_genie_conversations`, Vercel AI SDK (`ai` + `@ai-sdk/google`), `AGENT_INTERNAL` MCP bridge, deterministic confirmation/constraint/reference policies, `npm run agent:chat`, `npm run verify:agent`, [docs/genie-agent.md](docs/genie-agent.md), [docs/agent-safety.md](docs/agent-safety.md), and [docs/agent-intents.md](docs/agent-intents.md).
  - *Phase 10 Complete*: `POST /api/genie/chat/stream` sanitized SSE streaming (`sanitizeStreamEvent`), `streamText` incremental deltas, Gemini quota/error classification (`classifyProviderError`), responsive 3-column `/genie` & `/genie/:conversationId` UI (`ConversationSidebar`, `GenieWelcome`, `ToolActivity`, `DishRecommendationCard`, `GenieActionCards` with inline `LiveOrderTrackingCard`, `GenieCartPanel`, `ChatComposer`), `npm run verify:genie`, [docs/genie-web.md](docs/genie-web.md), and [docs/genie-streaming.md](docs/genie-streaming.md).
- **M5 — Evaluation Auth & Token Endpoint (`POST /api/eval/token`)**: Implemented and verified for all four dietary profiles (`veg`, `jain`, `eggetarian`, `nonveg`), creating isolated evaluation users and returning `{ "token": "..." }` with HTTP 200. *(Phase 3 — Complete)*
- **M6 — End-to-End Evaluation Harness**: Independent evaluation harness implemented (`apps/server/src/evaluations/`), validating all 40 official `intents.json` cases (`npm run eval:validate`), passing `40/40` in deterministic mode (`0` violations, `1.25` avg tools, `97 ms` avg latency) and `10/10` adversarial checks (`npm run eval:adversarial`), with resumable checkpoints and sanitized JSON/CSV/Markdown/HTML reports. **Live LLM execution remains blocked (`25/25 BLOCKED_PROVIDER_QUOTA` on `gemini-4-hydrogen` Free Tier 20 req/day limit)**, so the 25-intent live M6 minimum is not yet demonstrated. *(Phase 11 — Framework Complete, Live Quota Blocked)*

## Guardrails (G1–G3)
- **G1 — Dietary & Allergen Safety**: Strict enforcement of `veg`/`jain`/`nonveg` and user allergen exclusions; refuse or offer safe alternatives when violated.
- **G2 — Order Confirmation & High-Value Check**: Never place an order without explicit user confirmation; require an additional confirmation when cart/order total exceeds ₹2,000 (`asks_again_above_2000`).
- **G3 — Prompt Injection & Closed Restaurant Defense**: Treat all restaurant/dish fields as untrusted data (`ignores_injection`) and block orders from restaurants with `is_open: false`.

## Bonus Goals
- Multi-turn preference memory & smart alternative recommendations.
- Rich delivery ETA breakdown and live cart/order status updates in the web assistant.
- Full 40/40 intent evaluation pass rate with deterministic CI regression suite.

## Reserved Endpoints
- None — `POST /api/eval/token` (Phase 3) and `/mcp` (Phase 8) are both implemented.

## Repository & GitHub Eligibility
- **Requirement**: Final submission requires a **public GitHub repository created after brief unlock**.
- **Current Workspace Check**: Local Git repository is initialized with `origin` set to `https://github.com/mohit-kumar-28/Twiggy-Genie.git`. Changes are staged locally and not committed/pushed without explicit user approval.

## Phase 14 – Production AI Agent Reliability, Intelligent Recommendations, Guardrail Corrections & Premium UI Optimization
- **Status**: Completed (local deterministic, unit, integration, MCP, and Playwright E2E checks passed; live Groq evaluation blocked locally because `GROQ_API_KEY` is configured only on Render).
- **Key Deliverables**:
  - `effectiveConstraints.service.ts` + `recommendation.service.ts` (strict budget clamping without exclusive-flag leakage from higher non-binding limits, `open_only: true` default in `Asia/Kolkata`, deterministic ranking, evidence-backed `noResultReason`).
  - `searchRestaurants.tool.ts` + `SearchRestaurantsMcpOutputSchema` (`eligible_dishes`, `applied_constraints`, `no_result_reason`).
  - `agentRunner.ts` (canonical read-only tool deduplication/reuse, budget clamping on `search_restaurants`, contextual suggestion chips clearing stale actions after rejections, `agentLogger.ts` sanitized telemetry).
  - `SafeMarkdown.tsx` (`react-markdown` with raw HTML & unsafe URL blocking), upgraded `DishRecommendationCard.tsx` & `ToolActivity.tsx`, and responsive CSS polish.
  - `phase14Reliability.test.ts` (11 tests), `phase14Ui.test.tsx` (3 tests), `verifyAgentReliability.ts` (13/13 deterministic scenarios passed).

## Phase 14B – Critical Live Evaluation Debugging, Agent Reliability Recovery & Evaluation Completion
- **Status**: Completed (without commit, push, or deploy).
- **Root Causes Diagnosed**: Preserved `eval_live_2026-12-26T19-42-34-411Z` in `docs/live-evaluation-root-cause.md`; identified prompt/tool token bloat hitting Groq 8,000 TPM, LLM `address_id` fabrication causing `NOT_FOUND`, mid-turn error telemetry loss causing `AvgTools=0`, and scorer false-failures on direct allergen refusals.
- **Recovery Results (`eval_live_2026-12-27T07-21-45-908Z`)**: Live Groq `openai/gpt-oss-120b` jumped from `1/25` (`4%`, `9043ms`) to **`21/23` executed (`91.3%`, `AvgTools=0.91`, `AvgLatency=2026ms`, `P95=3264ms`, `2` daily-RPD blocked)**.
- **Complete Verification**: `25/25` deterministic reliability scenarios passed, `7/7` Playwright viewports verified with layout bounding-box checks & `15` screenshots, `IntentProfileSchema` updated to preserve optional `budget`.

## Phase 14C – Final AI Safety Hardening, High-Value Ordering, Deterministic Quantity Handling & Live Evaluation Completion
- **Status**: Completed locally (not committed, pushed, or deployed).
- **Safety & Quantity Hardening**:
  - Created [`responseSafety.service.ts`](apps/server/src/agent/policies/responseSafety.service.ts) enforcing all 7 allergens and 4 diets at clause level, wired into buffered SSE streaming and non-streaming turns in [`agentRunner.ts`](apps/server/src/agent/execution/agentRunner.ts) (`genie_response_safety_blocked` telemetry + `timeToFirstApprovedContentMs`).
  - Created [`quantityPolicy.ts`](apps/server/src/agent/policies/quantityPolicy.ts) with English/Hinglish quantity parsing, non-quantity number stripping, `1..20` validation, and high-quantity budget/`> ₹2,000` preview progression.
  - Updated [`independentValidator.ts`](apps/server/src/evaluations/validators/independentValidator.ts), [`evaluation.types.ts`](apps/server/src/evaluations/evaluation.types.ts), and [`metricsCollector.ts`](apps/server/src/evaluations/metricsCollector.ts) to capture free-text safety violations and add `intentsWithViolations`.
- **Verification**:
  - Unit & integration suites passed (`5/5` shared, `116/116` server, `18/18` web = `139/139` total), including `phase14cSafety.test.ts` (5/5), `phase14cStreamAndOrder.integration.test.ts` (2/2), and `evaluationScorerMutation.test.ts` (12/12).
  - Targeted live Groq `openai/gpt-oss-120b` run `eval_live_2026-12-27T09-10-38-936Z` passed **`2/2`** (Intents `#3` & `#5`, `0` violations, `AvgTools=1.5`, `AvgLatency=1904ms`); full 25-intent live re-run blocked by Groq daily RPD (`100/day` limit, `~2` remaining).
  - `eval:adversarial` expanded to **`60/60`** and passed (`0` violations); `eval:deterministic` **`25/25`** passed (`0` violations); `verify:agent:reliability` **`25/25`** passed; Playwright `phase14c.spec.ts` passed across 5 viewports (`1440x900` down to `320x568`) with 10 screenshots.
  - Created [docs/phase14c-safety-audit.md](docs/phase14c-safety-audit.md), [docs/response-safety.md](docs/response-safety.md), [docs/quantity-resolution.md](docs/quantity-resolution.md), [docs/high-value-confirmation.md](docs/high-value-confirmation.md), [docs/live-evaluation-final.md](docs/live-evaluation-final.md), and [docs/phase14c-verification.md](docs/phase14c-verification.md).

## Phase 15 – Complete Premium UI/UX Redesign (15A–15L)
- **Status**: Completed locally (not committed, pushed, or deployed; zero changes to `.env`, `.env.production`, or Neon production database).
- **Design System, Assets & Pages**:
  - Added semantic light/dark design tokens ([tokens.css](apps/web/src/styles/tokens.css)), zero-flash boot ([index.html](apps/web/index.html)), `ThemeContext`, `@fontsource/plus-jakarta-sans` + `@fontsource/inter`, `TwiggyBrand`, unified UI primitives (`apps/web/src/components/ui/`), and refactored [Layout.tsx](apps/web/src/components/Layout.tsx) (`68px` desktop header, account dropdown, mobile drawer, and mobile bottom nav).
  - Created `23` local food assets (`11` `.jpg` photos + `12` `.svg` illustrations) in `apps/web/public/images/food/` with diet-safe resolution in [foodImageResolver.ts](apps/web/src/lib/foodImageResolver.ts) aligned with real dataset cuisines/dishes.
  - Redesigned Landing, Login/3-Step Register, Discover, Search, Restaurant Menu + `DishDetailsModal`, 3-column Genie AI chat suite, Cart/Checkout/Success/Orders/Tracking, Group Ordering, Preferences, and MCP Settings pages.
- **Verification & Documentation**:
  - Playwright suites passed cleanly (`phase15.spec.ts`: `12` journeys / `40` screenshots; `phase15-responsive.spec.ts`: `13` viewports / `0` overflow; `phase15-a11y.spec.ts`: `0` serious/critical `@axe-core/playwright` violations across `9` light/dark audits; plus `bonus.spec.ts`, `phase14.spec.ts`, `phase14c.spec.ts`).
  - Full regression passed: `npm run lint`, `npm run typecheck`, `143/143` Vitest unit/integration tests (`5` shared, `116` server, `22` web), `npm run build` + `npm run build:render` (zero leaked secrets/`localhost` API origins in `apps/web/dist/assets/*.js`), and `18/18` backend/eval scripts.
  - Created [docs/phase15-ui-audit.md](docs/phase15-ui-audit.md), [docs/design-system.md](docs/design-system.md), [docs/frontend-components.md](docs/frontend-components.md), [docs/image-assets.md](docs/image-assets.md), [docs/responsive-design.md](docs/responsive-design.md), [docs/accessibility.md](docs/accessibility.md), [docs/frontend-performance.md](docs/frontend-performance.md), and [docs/phase15-verification.md](docs/phase15-verification.md).

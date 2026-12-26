# Twiggy Genie — Progress & Milestones

## Current Phase
- **Phase 13D — Connect Production Vercel Frontend to Render Backend**: Added [vercel.json](file:///c:/Users/BIT/Desktop/twiggy-genie/vercel.json) external rewrites (`/api/:path*`, `/health`, `/mcp`) + SPA fallback (`/(.*)` → `/index.html`), replaced hardcoded `localhost:4000` in `TokensPage.tsx` (`VITE_PUBLIC_MCP_URL`) and `GroupOrderPage.tsx` (same-origin `/api/groups/.../events`), updated `.env.example`, and created [docs/vercel-render-integration.md](file:///c:/Users/BIT/Desktop/twiggy-genie/docs/vercel-render-integration.md). Ready to commit & redeploy.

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

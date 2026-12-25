# Twiggy Genie System Architecture

## Monorepo Layout

- `packages/shared` (`@twiggy-genie/shared`): Shared Zod schemas, dietary/allergen/city/budget utilities, and API response contracts.
- `apps/server` (`@twiggy-genie/server`): Express API, Prisma ORM (`PostgreSQL`), Argon2id auth, discovery & eligibility engine, distance/ETA calculator, authoritative pricing, and transactional cart management.
- `apps/web` (`@twiggy-genie/web`): React + Vite + TypeScript SPA with cookie-based `AuthContext`, `CartContext`, responsive `CartDrawer`, `FilterDrawer`, and discovery/menu/search/cart pages.

## Core Data & Safety Flow

1. **Catalogue**: `120` restaurants and `3,000` dishes across `6` cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Pune`, `Chennai`), with untrusted free-form descriptions excluded from AI-facing serializers (`safeSerializer.ts`).
2. **Authentication**: HTTP-only `tg_session` cookies for web users and `Authorization: Bearer <token>` for `EVAL` and `MCP_BEARER` tokens (SHA-256 digests only).
3. **Eligibility & Discovery**: `evaluateDishEligibility` enforces profile + request diet/allergens, `Asia/Kolkata` opening hours (including `12` overnight venues), Haversine ETA (`DELIVERY_SPEED_KMPH=20`), and same-dish combined constraints.
4. **Cart & Pricing**: Row-locked (`FOR UPDATE`) single-restaurant carts with persisted request restrictions, integer-paise authoritative pricing (`calculateCartPricing`), and monotonic `version` increments.
5. **Checkout & Order Placement**: Two-step confirmation (`POST /api/orders/preview` → `POST /api/orders`) with SHA-256 confirmation digests, `ORDER_CONFIRMATION_TTL_SECONDS=300`, high-value additional confirmation above ₹2,000 (`HIGH_VALUE_ORDER_THRESHOLD_PAISE=200000`), and immutable `Order` / `OrderItem` / `OrderStatusHistory` (`PLACED`) records.
6. **Order Lifecycle & Real-Time Tracking**: Database-backed simulator (`FOR UPDATE SKIP LOCKED`, `demo` and `eta` modes, bounded catch-up across restarts), centralized state machine (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`, plus `CANCELLED` in `PLACED`/`ACCEPTED`), and authenticated SSE streams (`GET /api/orders/:orderId/events`, `GET /api/orders/events`) with `Last-Event-ID` replay and polling fallback.
7. **Remote MCP Server (`/mcp`)**: Stateless Streamable HTTP transport (`@modelcontextprotocol/sdk` `1.32.3`) with strict Bearer-only auth, Origin/payload/rate-limit guards, and all eight mandatory commerce tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) reusing the same domain services.
8. **Genie AI Agent (`/api/genie/*`)**: Conversational food-ordering agent using Vercel AI SDK (`ai` + `@ai-sdk/google`), deterministic constraint/confirmation/reference policies, short-lived `AGENT_INTERNAL` MCP bearer bridge, PostgreSQL `Conversation`/`Message` persistence, and `POST /api/genie/chat/stream` sanitized SSE streaming.
9. **Genie Web Chat UI (`/genie`)**: Responsive 3-column conversational ordering workspace (`ConversationSidebar`, `GeniePage` with streaming text, visible MCP `ToolActivity`, interactive `DishRecommendationCard`s, inline `OrderPreviewCard`/`HighValueApprovalCard`/`LiveOrderTrackingCard`/`CancellationCard`, and live `GenieCartPanel` synced via `CartContext` and `BroadcastChannel`).
10. **Official Dataset Evaluation Harness (`apps/server/src/evaluations/`)**: Independent evaluation runner executing `data/extracted/twiggy_genie_v1/intents.json` via `POST /api/eval/token`, `POST /api/genie/chat`, and `/mcp`, with `independentValidator.ts` verifying PostgreSQL state, `checkpointManager.ts` for resumable runs, and sanitized JSON/CSV/Markdown/HTML reporters under `reports/evaluations/`.
11. **Phase 12 Bonus Capabilities**:
    - **Preference Memory (`/api/preferences`, `/preferences`)**: Delivered-order frequency/recency scoring, favorites, usual detection (`>= 2` orders), memory reset cutoff, and safe cart reorder revalidation (plus additive MCP tools `get_preferences`, `get_usual_order`).
    - **Hinglish NLU (`language.service.ts`, `constraintPolicy.ts`, `confirmationPolicy.ts`)**: Deterministic Roman Hindi/Devanagari parsing for diet, allergens, budgets, quantities, spice, ETA, and confirmation safety.
    - **Voice Ordering (`apps/web/src/voice/`)**: Browser `SpeechRecognition` / `speechSynthesis` with explicit mic activation, editable transcripts, and playback-before-mic mutual exclusion.
    - **Collaborative Group Ordering (`/api/groups`, `/groups`, `/group/join/:token`)**: Row-locked group carts, SHA-256 invite links, per-participant diet/allergen checks, deterministic integer-paise fee allocation, SSE sync, and host-only two-step checkout.
    - **Time & Weather Context (`/api/discovery/context`, `get_contextual_recommendations`)**: `Asia/Kolkata` meal periods + cached Open-Meteo city-level weather with graceful fallback.

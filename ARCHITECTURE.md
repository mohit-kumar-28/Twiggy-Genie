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

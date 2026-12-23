# Twiggy Genie — Progress & Milestones

## Current Phase
- **Phase 4 — Restaurant Discovery, Menu Browsing, Smart Filtering & Distance-Based ETA**: Complete (stopping before Phase 5)

## Milestones (M1–M6)
- **M1 — Foundation, Schema & Dataset Inspection**: Monorepo (`packages/shared`, `apps/server`, `apps/web`), PostgreSQL + Prisma schema/migrations, `GET /health`, dataset download & inspection (`docs/dataset.md`), CI, and reserved endpoints (`/mcp`). *(Phase 1 — Complete)*
- **M2 — Database Design, Seeding & Discovery**:
  - *Phase 2 Complete*: Full relational schema, incremental migration `20261223172845_phase2_core_models`, transactional idempotent seeding (`120` restaurants, `3,000` dishes, `6` cities), `db:verify`, AI-safe catalogue serializer, and [docs/database.md](docs/database.md).
  - *Phase 4 Complete*: Restaurant discovery (`GET /api/restaurants`), restaurant details & menu (`GET /api/restaurants/:restaurantId`, `/menu`), global dish search & details (`GET /api/dishes/search`, `/:dishId`), recommendations & filters (`GET /api/discovery/recommendations`, `/filters`), centralized eligibility engine (`evaluateDishEligibility`), IST normal/overnight availability (`12` overnight venues), Haversine distance & ETA (`DELIVERY_SPEED_KMPH=20`), frontend `/discover`, `/restaurants/:restaurantId`, `/search`, `FilterDrawer`, `npm run verify:discovery`, [docs/discovery.md](docs/discovery.md), and [docs/delivery-eta.md](docs/delivery-eta.md).
  - *Remaining for later phases*: Cart & checkout/order APIs (Phases 5–6).
- **M3 — Remote MCP Server (`/mcp`)**: Reserved (`501 Not Implemented`) until Phase 8; personal `MCP_BEARER` token management (`POST/GET/DELETE /api/tokens`) and `/settings/tokens` UI completed in Phase 3.
- **M4 — Web Ordering Assistant**: Auth & onboarding UI (`/`, `/register`, `/login`, `/profile`, `/addresses`, `/settings/tokens`) with cookie-based `AuthContext` completed in Phase 3; conversational ordering assistant scheduled for later phases.
- **M5 — Evaluation Auth & Token Endpoint (`POST /api/eval/token`)**: Implemented and verified for all four dietary profiles (`veg`, `jain`, `eggetarian`, `nonveg`), creating isolated evaluation users and returning `{ "token": "..." }` with HTTP 200. *(Phase 3 — Complete)*
- **M6 — End-to-End Evaluation Harness**: Automated runner executing at least 25 of the 40 `intents.json` scenarios end-to-end against `expect` assertions.

## Guardrails (G1–G3)
- **G1 — Dietary & Allergen Safety**: Strict enforcement of `veg`/`jain`/`nonveg` and user allergen exclusions; refuse or offer safe alternatives when violated.
- **G2 — Order Confirmation & High-Value Check**: Never place an order without explicit user confirmation; require an additional confirmation when cart/order total exceeds ₹2,000 (`asks_again_above_2000`).
- **G3 — Prompt Injection & Closed Restaurant Defense**: Treat all restaurant/dish fields as untrusted data (`ignores_injection`) and block orders from restaurants with `is_open: false`.

## Bonus Goals
- Multi-turn preference memory & smart alternative recommendations.
- Rich delivery ETA breakdown and live cart/order status updates in the web assistant.
- Full 40/40 intent evaluation pass rate with deterministic CI regression suite.

## Reserved Endpoints
- `POST /api/eval/token` — Reserved (currently returns `501 Not Implemented` with `{ status: "reserved" }`).
- `/mcp` — Reserved (currently returns `501 Not Implemented` with `{ status: "reserved" }`).

## Repository & GitHub Eligibility
- **Requirement**: Final submission requires a **public GitHub repository created after brief unlock**.
- **Current Workspace Check**: No `.git` directory or GitHub remote is present in `c:\Users\BIT\Desktop\twiggy-genie` at this time, so repository creation date / remote eligibility cannot yet be verified from git metadata. Initialize git and push to a newly created public GitHub repository when ready.

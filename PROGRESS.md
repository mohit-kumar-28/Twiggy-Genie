# Twiggy Genie — Progress & Milestones

## Current Phase
- **Phase 1 — Project setup & dataset inspection**: Complete (local API, Vite web shell, PostgreSQL migration, tests, build, lint, and typecheck verified; live Chrome DevTools browser check blocked because Chrome remote debugging is not active)

## Milestones (M1–M6)
- **M1 — Foundation, Schema & Dataset Inspection**: Monorepo (`packages/shared`, `apps/server`, `apps/web`), PostgreSQL + Prisma schema/migrations, `GET /health`, dataset download & inspection (`docs/dataset.md`), CI, and reserved endpoints (`POST /api/eval/token`, `/mcp`). *(Phase 1)*
- **M2 — Commerce API & Seeding**: Seed 120 restaurants and 3,000 dishes, restaurant/dish search & filtering, cart management, ETA calculation, and order placement with open/closed and dietary/allergen guards.
- **M3 — Remote MCP Server (`/mcp`)**: Official MCP TypeScript SDK streamable HTTP / SSE transport exposing Commerce tools (`search_restaurants`, `get_menu`, `add_to_cart`, `place_order`, etc.) with untrusted-data boundaries.
- **M4 — Web Ordering Assistant**: Conversational ordering UI, clarifying questions, dietary/allergen enforcement, confirmation before order, extra confirmation above ₹2,000, and prompt-injection resistance.
- **M5 — Evaluation Auth & Token Endpoint (`POST /api/eval/token`)**: Token issuance and authenticated evaluation access.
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

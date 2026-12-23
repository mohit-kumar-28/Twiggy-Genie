# Twiggy Genie Authentication, Profiles & Token Architecture

## Overview

Twiggy Genie supports two complementary authentication mechanisms backed by PostgreSQL:

1. **Web Session Authentication** (`tg_session` HTTP-only cookie) for registered web users managing profiles, delivery addresses, and personal MCP tokens.
2. **Bearer Token Authentication** (`Authorization: Bearer <token>`) for evaluation users (`EVAL`) and personal MCP clients (`MCP_BEARER`).

Raw session tokens and bearer tokens are **never** stored in the database; only their **SHA-256 hex digests** (`hashToken`) are persisted.

## Password Hashing & Registration Flow

- **Endpoint**: `POST /api/auth/register`
- Passwords must be at least 8 characters and include at least one letter and one number.
- Passwords are hashed with **Argon2id** (`memoryCost: 19456`, `timeCost: 2`, `parallelism: 1`).
- `User`, `UserProfile`, and the initial `Session` are created in a single Prisma transaction.
- Budgets in Indian rupees (up to 2 decimal places) are converted to integer **paise** (`rupeesToPaise`).
- Email addresses are trimmed and lowercased; duplicate emails return `409 CONFLICT`.

## Login & Session Lifecycle

- **Endpoints**: `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`, `POST /api/auth/logout-all`
- Login verifies the Argon2id hash and rejects `isEvalUser` accounts with generic `401 INVALID_CREDENTIALS`.
- Login is protected by `express-rate-limit`.
- A new 32-byte cryptographically random session token is generated on login, rotating out any previous session cookie.
- Cookie settings: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production (`NODE_ENV=production` or `COOKIE_SECURE=true`), lifetime controlled by `SESSION_TTL` (default 7 days).
- Cookie-authenticated state-changing requests are protected by `Origin` CSRF validation (`requireCsrfProtection`).
- `POST /api/auth/logout` revokes the current session; `POST /api/auth/logout-all` revokes all web sessions for the user without revoking `MCP_BEARER` tokens.

## Bearer Token Authentication & Expiration / Revocation

- **Personal MCP Tokens**: `POST /api/tokens`, `GET /api/tokens`, `DELETE /api/tokens/:id` (require active web session).
  - Tokens use `type: MCP_BEARER`, 32 random bytes, `MCP_TOKEN_TTL` (default 30 days).
  - Raw tokens are displayed once at creation and never stored or returned again.
- **Evaluation Tokens**: `POST /api/eval/token` (unauthenticated public contract).
  - Every request transactionally creates a fresh `User` (`isEvalUser: true`), `UserProfile`, and `ApiToken` (`type: EVAL`, `EVAL_TOKEN_TTL` default 24 hours).
  - Returns HTTP `200` with `{ "token": "<raw-bearer-token>" }`.
  - Evaluation users have isolated profiles, addresses, carts, orders, confirmations, and conversations.
  - Expired evaluation users/tokens can be purged after `expires_at` passes without affecting registered users.

## Profile, Dietary Preferences, Allergens & Addresses

- **Profile**: `GET /api/profile`, `PATCH /api/profile`. Updating safety/budget/city preferences invalidates pending unconsumed `OrderConfirmation` records.
- **Dietary Profiles**: `veg` (Vegetarian), `nonveg` (Non-Vegetarian), `jain` (Jain), `eggetarian` (Eggetarian).
- **Allergen Normalization**: Normalizes aliases (`peanuts` → `peanut`, `tree nuts` → `tree_nut`, `milk` → `dairy`, `eggs` → `egg`, `soya` → `soy`), deduplicates, keeps `peanut` and `tree_nut` separate, and rejects unknown allergens.
- **Delivery Addresses**: `GET/POST /api/addresses`, `GET/PATCH/DELETE /api/addresses/:id`, `PATCH /api/addresses/:id/default`.
  - Enforces at most one default address per user (`addresses_one_default_per_user_idx`), auto-defaults the first address, and promotes the most recent remaining address if a default address is deleted.
  - Ownership is enforced via `req.auth.userId` on every query; inaccessible records return `404`.
  - Evaluation users without saved addresses use deterministic city reference coordinates (`CITY_FALLBACK_COORDINATES`).

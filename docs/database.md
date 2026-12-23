# Twiggy Genie Database Architecture

## Overview

Twiggy Genie uses **PostgreSQL** with **Prisma ORM**. All monetary values are stored as integer **paise** (`1 INR = 100 paise`) to avoid floating-point rounding errors. Token and confirmation secrets are stored exclusively as **SHA-256 hex digests** (`token_hash`, `confirmation_token_hash`).

## Entity-Relationship Diagram

```mermaid
erDiagram
    users ||--o| user_profiles : "has profile"
    users ||--o{ addresses : "has addresses"
    users ||--o{ sessions : "has sessions"
    users ||--o{ api_tokens : "has api tokens"
    users ||--o{ carts : "owns carts"
    users ||--o{ order_confirmations : "requests"
    users ||--o{ orders : "places"
    users ||--o{ conversations : "starts"

    restaurants ||--o{ dishes : "serves"
    restaurants ||--o{ carts : "selected in"
    restaurants ||--o{ orders : "fulfills"

    carts ||--o{ cart_items : "contains"
    carts ||--o{ order_confirmations : "confirmed by"

    dishes ||--o{ cart_items : "added to"
    dishes ||--o{ order_items : "ordered in"

    order_confirmations ||--o| orders : "authorizes"
    orders ||--o{ order_items : "includes"
    orders ||--o{ order_status_history : "tracks"
    conversations ||--o{ messages : "contains"
```

## Models & Relationships

| Table | Model | Primary Key | Key Foreign Keys & Deletion Policy | Unique Constraints |
| --- | --- | --- | --- | --- |
| `users` | `User` | `id` (`cuid`) | — | `email` (nullable unique) |
| `user_profiles` | `UserProfile` | `id` (`cuid`) | `user_id -> users.id` (`CASCADE`) | `user_id` (1:1) |
| `addresses` | `Address` | `id` (`cuid`) | `user_id -> users.id` (`CASCADE`) | Partial unique `(user_id) WHERE is_default = true` |
| `sessions` | `Session` | `id` (`cuid`) | `user_id -> users.id` (`CASCADE`) | `token_hash` |
| `api_tokens` | `ApiToken` | `id` (`cuid`) | `user_id -> users.id` (`CASCADE`) | `token_hash` |
| `restaurants` | `Restaurant` | `id` (`R001`–`R120`) | — | `id` |
| `dishes` | `Dish` | `id` (`D0001`–`D3000`) | `restaurant_id -> restaurants.id` (`CASCADE`) | `id` |
| `carts` | `Cart` | `id` (`cuid`) | `user_id -> users.id` (`CASCADE`), `restaurant_id -> restaurants.id` (`RESTRICT`) | Partial unique `(user_id) WHERE status = 'ACTIVE'` |
| `cart_items` | `CartItem` | `id` (`cuid`) | `cart_id -> carts.id` (`CASCADE`), `dish_id -> dishes.id` (`RESTRICT`) | `(cart_id, dish_id)` |
| `order_confirmations` | `OrderConfirmation` | `id` (`cuid`) | `user_id -> users.id` (`RESTRICT`), `cart_id -> carts.id` (`RESTRICT`) | `confirmation_token_hash` |
| `orders` | `Order` | `id` (`cuid`) | `user_id -> users.id` (`RESTRICT`), `restaurant_id -> restaurants.id` (`RESTRICT`), `confirmation_id -> order_confirmations.id` (`RESTRICT`) | `confirmation_id` |
| `order_items` | `OrderItem` | `id` (`cuid`) | `order_id -> orders.id` (`RESTRICT`), `dish_id -> dishes.id` (`RESTRICT`) | — |
| `order_status_history` | `OrderStatusHistory` | `id` (`cuid`) | `order_id -> orders.id` (`RESTRICT`) | — |
| `conversations` | `Conversation` | `id` (`cuid`) | `user_id -> users.id` (`CASCADE`) | — |
| `messages` | `Message` | `id` (`cuid`) | `conversation_id -> conversations.id` (`CASCADE`) | — |

## Indexing Strategy

- **User & Auth**: `users(email)`, `sessions(user_id, expires_at)`, `api_tokens(user_id, expires_at)`.
- **Catalogue Search**: `restaurants(city)`, `restaurants(cuisine)`, `restaurants(rating)`, `dishes(restaurant_id)`, `dishes(price_paise)`, `dishes(veg_type, jain_friendly, spice_level)`.
- **Cart & Order Lifecycle**: `carts(user_id)`, `orders(user_id)`, `orders(status)`, `order_confirmations(user_id, expires_at)`, `order_items(order_id)`, `order_status_history(order_id)`.
- **Assistant**: `conversations(user_id)`, `messages(conversation_id)`.

## Data Integrity Rules

Custom SQL `CHECK` constraints and partial unique indexes enforce:
- Positive quantities (`cart_items.quantity > 0`, `order_items.quantity > 0`) and positive `carts.version` / `order_confirmations.cart_version` / `dishes.prep_minutes` / `orders.estimated_delivery_minutes`.
- Non-negative monetary values (`price_paise`, `default_budget_paise`, `subtotal_paise`, `delivery_fee_paise`, `total_amount_paise`, `unit_price_paise`, `total_price_paise >= 0`).
- Valid ranges: `restaurants.rating` and `dishes.rating` in `[0, 5]`, `restaurants.price_band` in `[1, 4]`, `dishes.spice_level` in `[0, 5]`.
- At most one default address per user (`addresses_one_default_per_user_idx`).
- At most one active cart per user (`carts_one_active_per_user_idx`).
- One-to-one confirmation-to-order enforcement (`orders.confirmation_id` unique) and `RESTRICT` foreign keys on order history so historical order snapshots cannot be accidentally deleted or mutated.

## Monetary Value Handling

- Dataset dish prices (in rupees) are converted during seeding: `price_paise = price * 100`.
- `OrderItem` stores `dish_name`, `unit_price_paise`, `total_price_paise`, and `dish_snapshot` at placement time so future catalogue edits never alter past orders.

## Dataset Import & Database Commands

- **Generate Prisma Client**: `npm run db:generate`
- **Create/Run Dev Migrations**: `npm run db:migrate`
- **Apply Migrations**: `npm run db:migrate:deploy`
- **Seed Official Dataset (`data/extracted/twiggy_genie_v1/`)**: `npm run db:seed` (transactional, Zod-validated, idempotent upserts)
- **Verify Database Statistics**: `npm run db:verify`
- **Open Prisma Studio**: `npm run db:studio`

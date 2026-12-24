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
- [PROGRESS.md](PROGRESS.md) — Milestones M1–M6, guardrails G1–G3, and phase status

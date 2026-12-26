# Render Backend Deployment Guide (Phase 13C)

## 1. Render Service Setup
1. Sign in to [Render](https://render.com) and connect your public GitHub repository.
2. Create a new **Web Service** (or import the Blueprint [render.yaml](file:///c:/Users/BIT/Desktop/twiggy-genie/render.yaml)):
   - **Service Name**: `twiggy-genie-backend`
   - **Root Directory**: `.` (repository root)
   - **Runtime**: `Node` (Node.js `22.14.0` via `.node-version` and `engines: >=22.0.0`)
   - **Region**: `Singapore` (closest to Neon `ap-southeast-1`)
   - **Build Command**: `npm ci --include=dev && npm run build:render`
   - **Start Command**: `npm run start:render`
   - **Health Check Path**: `/health`

## 2. Complete Render Environment Variable Checklist

### Required Variables
| Variable | Secret | Recommended Value | Consumed By |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `production` | `index.ts`, `auth.controller.ts` |
| `DATABASE_URL` | **Yes** | Pooled Neon URL (`-pooler...neon.tech/neondb?sslmode=require`) | `db.ts`, Prisma |
| `SESSION_SECRET` | **Yes** | Random 32+ byte secret (auto-generated in `render.yaml`) | Session / token security |
| `FRONTEND_URL` | No | Deployed Vercel URL (e.g. `https://<app>.vercel.app`) | `app.ts` CORS/CSRF |
| `CORS_ORIGIN` | No | Same Vercel origin (comma-separated if multiple) | `app.ts` |
| `APP_PUBLIC_URL` | No | Same Vercel origin (for group invite URLs) | `groupOrder.service.ts` |
| `MCP_ALLOWED_ORIGINS` | No | Same Vercel origin | `mcp/routes.ts` |
| `COOKIE_SECURE` | No | `true` | `auth.controller.ts` |
| `COOKIE_SAME_SITE` | No | `none` (required for cross-site Vercel → Render cookies) | `auth.controller.ts` |

### Optional / Feature Variables
| Variable | Secret | Recommended Value | Consumed By |
| --- | --- | --- | --- |
| `DATABASE_URL_UNPOOLED` | **Yes** | Direct Neon URL (only needed for CLI migrations) | `prodDb.ts` |
| `AI_PROVIDER` | No | `google` (or `groq`, `openrouter`) | `agent.config.ts` |
| `AI_MODEL` | No | `gemini-2.5-flash` | `agent.config.ts` |
| `GOOGLE_GENERATIVE_AI_API_KEY` | **Yes** | Google AI Studio key (only if `AI_PROVIDER=google`) | `providerFactory.ts` |
| `GROQ_API_KEY` | **Yes** | Groq key (only if `AI_PROVIDER=groq`) | `providerFactory.ts` |
| `OPENROUTER_API_KEY` | **Yes** | OpenRouter key (only if `AI_PROVIDER=openrouter`) | `providerFactory.ts` |
| `MCP_ENABLED` | No | `true` | `mcp/routes.ts` |
| `MCP_BASE_URL` | No | `https://<service>.onrender.com/mcp` | `TokensPage` / docs |
| `MCP_INTERNAL_URL` | No | Optional loopback override (defaults to `http://127.0.0.1:${PORT}/mcp`) | `agent.config.ts` |
| `ORDER_SIMULATOR_ENABLED` | No | `true` | `orderSimulator.ts` |
| `ORDER_SIMULATOR_MODE` | No | `demo` (or `eta`) | `simulatorConfig.ts` |
| `DELIVERY_SPEED_KMPH` | No | `20` | `eta.service.ts` |
| `WEATHER_ENABLED` | No | `true` | `weather.service.ts` |
| `GROUP_ORDER_ENABLED` | No | `true` | `groupOrder.service.ts` |

## 3. Production Architecture Notes
- **Neon Database**: Application queries use the pooled `DATABASE_URL`. Seeding and destructive resets never run on startup.
- **MCP & Genie**: `POST /mcp` and `POST /api/eval/token` accept `Authorization: Bearer <token>` without requiring a browser `Origin`. Internal Genie-to-MCP defaults to `http://127.0.0.1:${PORT}/mcp`.
- **Simulator & Free-Tier Suspension**: `startOrderSimulator(prisma)` starts automatically on boot and recovers overdue transitions on restart (`FOR UPDATE SKIP LOCKED`), though Render free-tier services spin down after 15 minutes of inactivity.
- **SSE & Streaming**: `app.set("trust proxy", 1)` and `X-Accel-Buffering: no` + 15s heartbeats + `server.closeAllConnections?.()` ensure clean SSE streaming and zero-downtime restarts.

## 4. Troubleshooting & Redeployment
- **Cross-site login cookies failing**: Confirm `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=none`, and `FRONTEND_URL` matches the exact `https://` Vercel origin (no trailing slash).
- **Redeployment**: Push to the tracked GitHub branch or click **Manual Deploy → Deploy latest commit** in Render.

# Vercel + Render Production Integration Guide (Phase 13D)

## 1. Deployed Endpoints
- **Production Frontend (Vercel)**: `https://twiggy-genie-ten-delta.vercel.app`
- **Production Backend (Render)**: `https://twiggy-genie-66m7.onrender.com`
- **Public MCP Endpoint**: `https://twiggy-genie-66m7.onrender.com/mcp`
- **Backend Health Endpoint**: `https://twiggy-genie-66m7.onrender.com/health`

## 2. Root Cause of Initial 404s & `vercel.json` Solution
Without `vercel.json`, Vercel served only static assets from `apps/web/dist`, causing `/health`, `/api/*`, `/mcp`, and client-side React Router routes (e.g. `/login`) to return `404`.

[vercel.json](file:///c:/Users/BIT/Desktop/twiggy-genie/vercel.json) resolves this by placing external backend rewrites **before** the SPA fallback:
1. `/api/:path*` → `https://twiggy-genie-66m7.onrender.com/api/:path*`
2. `/health` → `https://twiggy-genie-66m7.onrender.com/health`
3. `/mcp` → `https://twiggy-genie-66m7.onrender.com/mcp`
4. `/(.*)` → `/index.html` (React Router SPA fallback)

## 3. Authentication, Cookies & Same-Origin Forwarding
- All browser `fetch` and `EventSource` requests use relative same-origin paths (`/api/...`, `/health`, `/mcp`) with `credentials: "include"`.
- Cookies set by Render are forwarded same-origin through the Vercel proxy, and `app.set("trust proxy", 1)` + `COOKIE_SECURE=true` + `COOKIE_SAME_SITE=none` (or `lax` over same-origin proxy) keep session cookies and CSRF protection working seamlessly.

## 4. Required Vercel Environment Variables
| Variable | Value | Secret? |
| --- | --- | --- |
| `VITE_PUBLIC_MCP_URL` | `https://twiggy-genie-66m7.onrender.com/mcp` | No |

> Never configure `DATABASE_URL`, `SESSION_SECRET`, or LLM API keys in Vercel.

## 5. Post-Redeploy Verification Checklist
- [ ] `GET https://twiggy-genie-ten-delta.vercel.app/health` returns HTTP `200` JSON (`"status":"ok"`).
- [ ] `GET https://twiggy-genie-ten-delta.vercel.app/api/auth/me` returns HTTP `401` (not `404`) when unauthenticated.
- [ ] `GET https://twiggy-genie-ten-delta.vercel.app/login` loads the React app on direct refresh.
- [ ] Registration, login, refresh persistence, discovery, cart, Genie streaming, and `/settings/tokens` (`https://twiggy-genie-66m7.onrender.com/mcp`) work end-to-end.

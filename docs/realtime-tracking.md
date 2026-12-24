# Real-Time Order Tracking & SSE Architecture

Twiggy Genie provides authenticated order tracking, scoped order history, cancellation, and Server-Sent Events (SSE) with automatic reconnection and polling fallback.

## 1. HTTP & SSE Endpoints

All endpoints require authentication via HTTP-only session cookie or `Authorization: Bearer <token>` and strictly scope data to `req.auth.userId` (returning `404` for inaccessible orders).

| Method & Path | Purpose |
| --- | --- |
| `GET /api/orders?scope=active` | Lists orders filtered by `scope` (`all`, `active`, `delivered`, `cancelled`) with `remainingSeconds`, `progressPercentage`, and `canCancel`. |
| `GET /api/orders/:orderId/track` | Returns full `OrderTrackingView` (status, progress %, commercial vs simulated ETA, `canCancel`, items, pricing, and chronological `timeline`). |
| `POST /api/orders/:orderId/cancel` | Cancels an order in `PLACED` or `ACCEPTED` state with a validated reason (`409 ORDER_CANNOT_BE_CANCELLED` otherwise). |
| `GET /api/orders/:orderId/events` | SSE stream for a single order. Supports `Last-Event-ID` header or `?lastEventSequence=` replay from `order_status_history`, plus 20s heartbeats. |
| `GET /api/orders/events` | User-scoped SSE stream delivering `order_status_changed`, `order_delivered`, and `order_cancelled` events across all active orders. |

## 2. SSE Connection & Recovery Flow

```mermaid
sequenceDiagram
    participant UI as Web Client (useOrderTracking)
    participant API as Express SSE Controller
    participant DB as PostgreSQL
    participant Bus as orderEventBus
    UI->>API: GET /api/orders/:orderId/events (Last-Event-ID: 2)
    API->>DB: Verify order ownership & fetch history where eventSequence > 2
    API-->>UI: 200 text/event-stream (id: 3, event: order_status_changed)
    API->>Bus: subscribeOrder(orderId)
    loop Every 20s while idle
        API-->>UI: : heartbeat
    end
    Note over Bus,API: Simulator commits PREPARING -> OUT_FOR_DELIVERY
    Bus-->>API: OrderSseEvent (eventSequence: 4)
    API-->>UI: id: 4, event: order_status_changed, data: {...}
```

### Polling Fallback & Reconnection

- `useOrderTracking` opens `EventSource` with `withCredentials: true`.
- If `EventSource` errors or is unavailable, the hook falls back to polling `GET /api/orders/:orderId/track` every `3000ms` until the order reaches a terminal state (`DELIVERED` or `CANCELLED`).
- When SSE reconnects, `Last-Event-ID` ensures any missed `OrderStatusHistory` transitions are replayed before live subscription begins.

## 3. Authentication & Deployment Notes

- **Auth**: Web clients authenticate via HTTP-only cookies (`withCredentials: true`). MCP/eval clients can use `Authorization: Bearer <token>`.
- **Deployment**: Because the simulator runs in-process against PostgreSQL (`FOR UPDATE SKIP LOCKED`) and SSE holds long-lived HTTP connections, deploy the backend on a persistent Node.js host connected to PostgreSQL (not short-lived serverless functions that terminate background intervals or SSE sockets).

## 4. Future Phase Integration

- **MCP Tools (Phase 8)**: `track_order` will reuse `trackOrder()` and `cancel_order` will reuse `cancelOrder()` from `orderTracking.service.ts`.
- **Genie Chat (Phase 9)**: `OrderNotifications.tsx` listens for `order_status_changed` and emits `window` `twiggy:order-update` (`GenieOrderUpdateEvent`) events for live in-chat status cards.

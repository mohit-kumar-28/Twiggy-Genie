# Order Lifecycle & Simulator Architecture

Twiggy Genie implements a deterministic, database-backed simulated order lifecycle so orders progress automatically across backend restarts without relying on browser timers or external queues.

## 1. Official Order Statuses

The `OrderStatus` enum defines six states:

| Status | Terminal | Progress % | Meaning |
| --- | --- | --- | --- |
| `PLACED` | No | 10% | Order created transactionally from a valid `OrderConfirmation`. |
| `ACCEPTED` | No | 25% | Restaurant accepted the order. |
| `PREPARING` | No | 50% | Kitchen is preparing the food. |
| `OUT_FOR_DELIVERY` | No | 80% | Simulated delivery partner has picked up the order. |
| `DELIVERED` | Yes | 100% | Simulated delivery has reached the customer. |
| `CANCELLED` | Yes | 0% | Order cancelled by the user before preparation started. |

## 2. State Machine & Cancellation Policy

`orderStateMachine.service.ts` enforces strict forward-only transitions:

- `PLACED` -> `ACCEPTED` or `CANCELLED`
- `ACCEPTED` -> `PREPARING` or `CANCELLED`
- `PREPARING` -> `OUT_FOR_DELIVERY` (cancellation blocked: `PREPARATION_STARTED`)
- `OUT_FOR_DELIVERY` -> `DELIVERED` (cancellation blocked: `OUT_FOR_DELIVERY_CANNOT_CANCEL`)
- `DELIVERED` -> terminal (cancellation blocked: `ALREADY_DELIVERED`)
- `CANCELLED` -> terminal (cancellation blocked: `ALREADY_CANCELLED`)

```mermaid
stateDiagram-v2
    [*] --> PLACED: Checkout (CHECKOUT)
    PLACED --> ACCEPTED: Simulator (SIMULATOR)
    PLACED --> CANCELLED: User Cancel (USER)
    ACCEPTED --> PREPARING: Simulator (SIMULATOR)
    ACCEPTED --> CANCELLED: User Cancel (USER)
    PREPARING --> OUT_FOR_DELIVERY: Simulator (SIMULATOR)
    OUT_FOR_DELIVERY --> DELIVERED: Simulator (SIMULATOR)
    DELIVERED --> [*]
    CANCELLED --> [*]
```

### Cancellation Workflow

```mermaid
flowchart TD
    A["POST /api/orders/:orderId/cancel"] --> B["Authenticate user & validate reason"]
    B --> C["Begin DB Transaction"]
    C --> D["SELECT ... FOR UPDATE on orders row"]
    D --> E{"Order belongs to user?"}
    E -- No --> F["Return 404 ORDER_NOT_FOUND"]
    E -- Yes --> G{"Status in PLACED or ACCEPTED?"}
    G -- No --> H["Return 409 ORDER_CANNOT_BE_CANCELLED"]
    G -- Yes --> I["Update status=CANCELLED, nextTransitionAt=null, statusVersion+1"]
    I --> J["Insert OrderStatusHistory (source=USER, eventSequence+1)"]
    J --> K["Commit Transaction"]
    K --> L["Publish SSE order_cancelled & return OrderTrackingView"]
```

## 3. Simulator Timing Modes

Configured via environment variables (`simulatorConfig.ts`):

| Variable | Default | Description |
| --- | --- | --- |
| `ORDER_SIMULATOR_ENABLED` | `true` | Enables background polling in server startup. |
| `ORDER_SIMULATOR_MODE` | `demo` | `demo` (fast) or `eta` (proportional to commercial ETA). |
| `ORDER_SIMULATOR_POLL_INTERVAL_MS` | `2000` | Poll interval in milliseconds. |
| `ORDER_ACCEPT_DELAY_SECONDS` | `15` | `PLACED -> ACCEPTED` delay in `demo` mode. |
| `ORDER_PREPARING_DELAY_SECONDS` | `30` | `ACCEPTED -> PREPARING` delay in `demo` mode. |
| `ORDER_OUT_FOR_DELIVERY_DELAY_SECONDS` | `60` | `PREPARING -> OUT_FOR_DELIVERY` delay in `demo` mode. |
| `ORDER_DELIVERED_DELAY_SECONDS` | `45` | `OUT_FOR_DELIVERY -> DELIVERED` delay in `demo` mode. |
| `ORDER_SIMULATOR_BATCH_SIZE` | `25` | Max due orders locked per tick. |

- **Demo Mode (`150s` total)**: `00:00 PLACED` -> `00:15 ACCEPTED` -> `00:45 PREPARING` -> `01:45 OUT_FOR_DELIVERY` -> `02:30 DELIVERED`.
- **ETA Mode**: `ACCEPTED` at 10%, `PREPARING` at 25%, `OUT_FOR_DELIVERY` at 70%, `DELIVERED` at 100% of `estimatedDeliveryMinutes`, with a 5-second minimum per stage.
- **Commercial ETA Preservation**: `estimatedDeliveryMinutes` and `estimatedDeliveryAt` remain untouched; `simulatedDeliveryAt` tracks the simulated completion schedule separately.

## 4. Concurrency & Restart-Safe Recovery

### Simulator Transaction Execution (`FOR UPDATE SKIP LOCKED`)

```mermaid
sequenceDiagram
    participant Sim as Simulator Tick
    participant DB as PostgreSQL
    participant Bus as orderEventBus
    Sim->>DB: BEGIN
    Sim->>DB: SELECT id FROM orders WHERE status IN (...) AND next_transition_at <= now LIMIT 25 FOR UPDATE SKIP LOCKED
    DB-->>Sim: Locked due order IDs
    loop Each due order (bounded catch-up max 4 stages)
        Sim->>Sim: Validate next transition via orderStateMachine
        Sim->>DB: UPDATE orders SET status, timestamps, next_transition_at, status_version+1
        Sim->>DB: INSERT INTO order_status_history (order_id, previous_status, status, source='SIMULATOR', event_sequence)
    end
    Sim->>DB: COMMIT
    Sim->>Bus: Publish order_status_changed / order_delivered after commit
```

### Concurrent Cancellation vs. Simulator Progression

```mermaid
sequenceDiagram
    participant User as User Cancel Request
    participant Sim as Simulator Worker
    participant DB as PostgreSQL
    User->>DB: BEGIN; SELECT ... FOR UPDATE (acquires row lock)
    Sim->>DB: SELECT ... FOR UPDATE SKIP LOCKED (skips locked row)
    User->>DB: UPDATE status='CANCELLED', next_transition_at=NULL; COMMIT
    Note over Sim: Next tick ignores CANCELLED order (terminal state)
```

### Restart Recovery

On server restart, `orders` retains `nextTransitionAt` and `statusVersion`. The simulator queries `status IN ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY') AND next_transition_at <= now`. If multiple stages became overdue while offline, `runSimulatorTick` advances the order step-by-step (up to `MAX_CATCHUP_STAGES_PER_TICK = 4`) and records every intermediate `OrderStatusHistory` row with monotonic `eventSequence` so no stage is ever skipped.

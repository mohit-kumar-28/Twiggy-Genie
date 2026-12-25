# Genie AI Agent Architecture

Genie (`apps/server/src/agent/`) is Twiggy's conversational food ordering assistant. It translates natural-language requests into authenticated MCP tool calls while keeping all safety, pricing, confirmation, and order-placement authority in deterministic TypeScript code.

## 1. End-to-End Agent & MCP Bridge Architecture

```mermaid
flowchart TD
    U["Authenticated User"] -->|"POST /api/genie/chat"| API["Genie Chat API"]
    API --> CONV["Conversation Manager (PostgreSQL)"]
    API --> POL["Deterministic Policy & Constraint Engine"]
    API --> BRIDGE["Internal AGENT_INTERNAL Bearer Token"]
    POL --> LLM["Vercel AI SDK (ai + @ai-sdk/google)"]
    LLM -->|"Tool Proposals"| RUN["Controlled Tool Executor"]
    RUN -->|"Official MCP Client + StreamableHTTPClientTransport"| MCP["POST /mcp"]
    BRIDGE --> MCP
    MCP --> SVC["Phase 4-7 Commerce Services"]
    SVC --> DB[("PostgreSQL / Prisma")]
```

### User-to-MCP Authentication Bridge

```mermaid
sequenceDiagram
    participant User as Web/Eval User
    participant Genie as Genie Runner
    participant DB as PostgreSQL (api_tokens)
    participant MCP as POST /mcp
    User->>Genie: POST /api/genie/chat (session cookie or bearer)
    Genie->>DB: Issue short-lived AGENT_INTERNAL token (SHA-256 hash)
    Genie->>MCP: Connect AgentMcpClient with Bearer <rawToken>
    MCP->>DB: Validate token & bind McpAuthContext(userId)
    Note over Genie,MCP: Execute search, menu, cart, preview, track, cancel
    Genie->>DB: Revoke AGENT_INTERNAL token in finally block
```

## 2. Multi-Turn Conversation State Machine

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> SHOWING_RESULTS: search_restaurants / get_menu
    SHOWING_RESULTS --> CART_UPDATED: add_to_cart
    CART_UPDATED --> AWAITING_CART_REPLACEMENT: CART_RESTAURANT_CONFLICT
    AWAITING_CART_REPLACEMENT --> CART_UPDATED: Explicit Yes (replace_cart)
    CART_UPDATED --> AWAITING_ORDER_CONFIRMATION: preview_order
    AWAITING_ORDER_CONFIRMATION --> AWAITING_HIGH_VALUE_CONFIRMATION: Yes & total > ₹2,000
    AWAITING_ORDER_CONFIRMATION --> ORDER_PLACED: Yes & total <= ₹2,000
    AWAITING_HIGH_VALUE_CONFIRMATION --> ORDER_PLACED: Second Explicit Yes
    ORDER_PLACED --> TRACKING_ORDER: track_order
    TRACKING_ORDER --> AWAITING_CANCELLATION_CONFIRMATION: cancel_order requested
    AWAITING_CANCELLATION_CONFIRMATION --> ORDER_CANCELLED: Explicit Yes
```

## 3. Core Flows

### Restaurant Discovery
```mermaid
flowchart LR
    M["User Message"] --> P["parseNaturalConstraints()"]
    P --> MG["mergeConstraints(profile, context, parsed)"]
    MG --> SR["MCP search_restaurants"]
    SR --> R["Store up to 6 displayed dishes in structuredContext"]
```

### Cart Modification
```mermaid
flowchart LR
    M["Make it two / Swap for less spicy"] --> V["MCP view_cart / get_menu"]
    V --> A["MCP add_to_cart (set_quantity / substitute)"]
    A --> C["Update currentCartVersion & invalidate stale previews"]
```

### Order Tracking & Cancellation
```mermaid
sequenceDiagram
    participant U as User
    participant G as Genie Runner
    participant M as MCP (/mcp)
    U->>G: "Where is my order?"
    G->>M: track_order(order_id)
    M-->>G: Status, ETA, can_cancel, timeline
    U->>G: "Cancel my order"
    G->>M: track_order(order_id)
    G-->>U: AWAITING_CANCELLATION_CONFIRMATION
    U->>G: "Yes"
    G->>M: cancel_order(order_id)
    M-->>G: ORDER_CANCELLED
```

## 4. Provider Configuration & Local Testing
- **SDK**: `ai` (`^7.1.20`) + `@ai-sdk/google` (`^4.0.149`).
- **Env Vars**: `AI_PROVIDER=google`, `GOOGLE_GENERATIVE_AI_API_KEY`, `AI_MODEL`, `AI_TEMPERATURE=0.2`, `AI_MAX_TOOL_STEPS=12`, `AI_MAX_TOOL_CALLS=16`, `AI_REQUEST_TIMEOUT_MS=45000`, `AI_MAX_OUTPUT_TOKENS=1500`, `AGENT_CONTEXT_MESSAGE_LIMIT=20`, `AGENT_MCP_TOKEN_TTL_SECONDS=300`.
- **Local Scripts**: `npm run agent:chat` (interactive CLI) and `npm run verify:agent` (15-scenario real LLM verification).

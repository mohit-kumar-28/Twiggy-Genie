# MCP Security & Trust Boundaries

Twiggy Genie treats all external MCP clients and all catalogue text as untrusted. Every dietary, allergen, budget, confirmation, and ownership rule is enforced server-side inside PostgreSQL transactions.

## 1. Authentication & Per-Request Context Isolation

```mermaid
sequenceDiagram
    participant Client as External MCP Client
    participant Auth as Bearer Auth Middleware
    participant DB as PostgreSQL (api_tokens)
    participant MCP as Request-Scoped McpServer
    Client->>Auth: POST /mcp (Authorization: Bearer <token>)
    Auth->>DB: Lookup SHA-256(token), check revokedAt & expiresAt
    DB-->>Auth: User + TokenId + TokenType (EVAL / MCP_BEARER)
    Auth->>MCP: Create isolated McpAuthContext (userId, requestId)
    Note over MCP: No global currentUserId; zero shared mutable state
```

## 2. Discovery & Cart Guardrail Flow

```mermaid
flowchart TD
    A["MCP Tool Call (search_restaurants / add_to_cart)"] --> B["Strict Zod Input Parse (rejects user_id, price overrides)"]
    B --> C["Load Saved UserProfile (diet, allergens, budgetPaise)"]
    C --> D["Intersect Stricter Request Constraints"]
    D --> E["evaluateDishEligibility (diet, allergens, hours, ETA)"]
    E --> F{"Cart Total <= Effective Budget?"}
    F -- No --> G["Return isError=true (BUDGET_EXCEEDED), cart unchanged"]
    F -- Yes --> H["Commit TX, increment cart version, invalidate stale previews"]
```

## 3. Secure Order Confirmation & High-Value Flow

```mermaid
sequenceDiagram
    participant Client as MCP Client
    participant Prev as preview_order
    participant Place as place_order
    participant DB as PostgreSQL
    Client->>Prev: preview_order()
    Prev->>DB: Revalidate cart, pricing, ETA, diet, allergens, budget
    Prev-->>Client: confirmation_id (32-byte random, SHA-256 stored)
    Note over Client: Present preview & obtain explicit user approval
    Client->>Place: place_order(confirmation_id)
    alt Total <= ₹2,000
        Place->>DB: SELECT ... FOR UPDATE, consume confirmation, create Order
        Place-->>Client: order_id (PLACED)
    else Total > ₹2,000
        Place-->>Client: isError=true (ADDITIONAL_CONFIRMATION_REQUIRED + additional_confirmation_id)
        Note over Client: Obtain separate explicit user approval
        Client->>Place: place_order(confirmation_id, additional_confirmation_id)
        Place->>DB: Verify both digests, consume, create Order
        Place-->>Client: order_id (PLACED)
    end
```

## 4. Order Tracking & Cancellation Flow

```mermaid
sequenceDiagram
    participant Client as MCP Client
    participant Track as track_order / cancel_order
    participant DB as PostgreSQL
    Client->>Track: track_order(order_id)
    Track->>DB: Query WHERE id=order_id AND userId=auth.userId
    alt Foreign or Missing Order
        Track-->>Client: isError=true (ORDER_NOT_FOUND)
    else Owned Order
        Track-->>Client: Status, progress %, remaining_seconds, timeline
    end
```

## 5. Prompt Injection Protections

- Free-form restaurant descriptions (including the eight known injected records `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118` and any unseen injections) are excluded from MCP `search_restaurants`, `get_menu`, `view_cart`, `preview_order`, and `place_order` responses.
- Tool descriptions are static and application-controlled; catalogue text can never select tool names, override prices, weaken diets/allergens, or bypass confirmation.

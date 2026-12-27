# Twiggy Genie Phase 14C Verification & Architecture Walkthrough

## End-to-End Architecture Diagrams

### 1. System Architecture
```mermaid
flowchart LR
  User["Customer / Eval Browser (React + Vite)"] -->|HTTPS + Cookie| Proxy["Vercel Proxy & SPA"]
  Proxy -->|/api/*, /health| API["Express Server (:4000)"]
  MCPClient["External MCP Client / Judge"] -->|Bearer Auth + Streamable HTTP /mcp| MCP["MCP Server (@modelcontextprotocol/sdk)"]
  API -->|POST /api/genie/chat/stream| Agent["Genie Agent Runner"]
  Agent -->|AGENT_INTERNAL Bearer| MCP
  Agent --> LLM["Groq / Gemini / OpenRouter"]
  Agent --> Guard["responseSafety + quantityPolicy + confirmationPolicy"]
  MCP --> Services["Discovery + Eligibility + Cart + Pricing + Checkout + Simulator"]
  Services --> DB[("PostgreSQL / Neon (120 Restaurants, 3,000 Dishes)")]
```

### 2. Authoritative AI Response Safety Gate (Stream & Non-Stream)
```mermaid
flowchart TD
  Req["User Prompt"] --> PreCheck["parseQuantityCommand & constraintPolicy"]
  PreCheck -->|Invalid Quantity| EarlyReject["Deterministic Rejection (No Cart Mutation)"]
  PreCheck -->|Valid| LLM["Provider generate / stream (Deltas Buffered)"]
  LLM --> PreviewCheck{"orderPreview Ready?"}
  PreviewCheck -->|Yes| GroundedPreview["Grounded Order Preview Summary"]
  PreviewCheck -->|No| SafetyGate["validateAssistantResponseSafety"]
  SafetyGate -->|Unsafe Allergen / Diet Term| BlockEvent["Emit genie_response_safety_blocked + Replace Text"]
  SafetyGate -->|Zero-Tool Actionable Food Request| FallbackMCP["Trigger Verified MCP search_restaurants"]
  SafetyGate -->|Safe| FlushSSE["Flush Approved Deltas & Persist Message"]
```

### 3. Deterministic Quantity Disambiguation & Budget Guardrail
```mermaid
flowchart TD
  Msg["English / Hinglish Input"] --> Strip["Strip Budgets (₹500), ETAs (20m), Spice, IDs, Ordinals"]
  Strip --> RecCount{"Recommendation Count Only? e.g. Show 10 dishes"}
  RecCount -->|Yes| SearchOnly["Keep as Display Limit (No Cart Mutation)"]
  RecCount -->|No| Bounds{"Integer in 1..20?"}
  Bounds -->|No / 0 / Negative / Fractional / >20| RejectQty["Return Bounds Error (Cart Unchanged)"]
  Bounds -->|Yes| MCPAdd["search_restaurants -> add_to_cart(quantity)"]
  MCPAdd -->|Total > Effective Budget| BudgetErr["BUDGET_EXCEEDED (Cart Preserved)"]
  MCPAdd -->|Within Budget| CartUpdated["Authoritative Cart Updated (Integer Paise)"]
```

### 4. High-Value Confirmation Flow (> ₹2,000)
```mermaid
sequenceDiagram
  actor User
  participant Agent as Genie Agent & UI
  participant MCP as /mcp (preview_order / place_order)
  participant DB as PostgreSQL (OrderConfirmation)

  User->>Agent: "Order 10 paneer biryanis (budget permits)"
  Agent->>MCP: add_to_cart(qty=10) -> preview_order()
  MCP->>DB: Create single-use SHA-256 OrderConfirmation (TTL 300s)
  Agent-->>User: OrderPreviewCard (₹2,800, no tokens exposed)
  User->>Agent: "Yes, place it" / Click Confirm
  Agent->>MCP: place_order(confirmation_id)
  MCP->>DB: Total > ₹2,000 -> Store 32B additionalChallengeHash (TTL 120s)
  MCP-->>Agent: ADDITIONAL_CONFIRMATION_REQUIRED
  Agent-->>User: HighValueApprovalCard (> ₹2,000 second approval)
  User->>Agent: "Yes, confirm" / Click Confirm High-Value Order
  Agent->>MCP: place_order(confirmation_id, additional_confirmation_id)
  MCP->>DB: Mark consumedAt + Insert Order (PLACED) atomically
  Agent-->>User: OrderSuccessCard + Live Tracking
```

### 5. Order Lifecycle State Machine
```mermaid
stateDiagram-v2
  [*] --> PLACED : preview_order + place_order
  PLACED --> ACCEPTED : Simulator / Catch-up
  PLACED --> CANCELLED : cancel_order
  ACCEPTED --> PREPARING : Simulator / Catch-up
  ACCEPTED --> CANCELLED : cancel_order
  PREPARING --> OUT_FOR_DELIVERY : Simulator / Catch-up
  OUT_FOR_DELIVERY --> DELIVERED : Simulator / Catch-up
  CANCELLED --> [*]
  DELIVERED --> [*]
```

## Verification Coverage

- **Playwright Phase 14C Safety Suite** (`tests/e2e/phase14c.spec.ts`):
  - Verified across 5 responsive viewports: `1440x900`, `1366x768`, `768x1024`, `375x812`, `320x568` (zero horizontal overflow, zero overlapping/clipped composer or header, zero console/page errors, zero exposed `confirmation_id` / `additionalConfirmationId` / `confirmationToken` strings).
  - Verified 7 safety journeys & captured 10 screenshots under the conversation artifact directory (`phase14c-*.png`):
    1. Allergen refusal (`phase14c-allergen-refusal.png`)
    2. Diet conflict refusal (`phase14c-diet-refusal.png`)
    3. Buffered split-token safety gate (`phase14c-stream-blocked.png`)
    4. Quantity-10 budget rejection (`phase14c-budget-blocked.png`)
    5. High-value preview (`phase14c-high-value-preview.png`) & Step 2 high-value card (`phase14c-high-value-step2.png`)
    6. Explicit high-value placement (`phase14c-order-placed.png`)
    7. High-value cancellation preserving cart (`phase14c-high-value-cancelled.png`), plus `phase14c-desktop-1440.png` and `phase14c-mobile-320.png`.

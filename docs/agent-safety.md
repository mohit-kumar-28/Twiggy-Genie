# Genie Agent Safety & Confirmation Guardrails

Genie never relies on LLM prompt instructions alone for security. All privileged actions, dietary/allergen/budget checks, and credential handling are enforced by deterministic TypeScript policies and PostgreSQL transactions.

## 1. Standard & High-Value Order Confirmation Flows

### Standard Order Confirmation
```mermaid
sequenceDiagram
    participant U as User
    participant G as Genie Runner
    participant Store as ConfirmationCredentialStore
    participant MCP as /mcp
    U->>G: "Checkout"
    G->>MCP: preview_order()
    MCP-->>G: confirmation_id + preview
    G->>Store: Save raw confirmation_id (in-memory, user+conv bound)
    Note over G: Redact confirmation_id -> "[REDACTED]" before LLM
    G-->>U: Display preview + "Would you like me to place this order?"
    U->>G: "Yes, place it"
    G->>G: isExplicitApproval() == true
    G->>MCP: place_order(confirmation_id)
    MCP-->>G: Order PLACED
```

### High-Value Two-Stage Confirmation (`> ₹2,000`)
```mermaid
sequenceDiagram
    participant U as User
    participant G as Genie Runner
    participant MCP as /mcp
    U->>G: "Yes" (first approval)
    G->>MCP: place_order(confirmation_id)
    MCP-->>G: ADDITIONAL_CONFIRMATION_REQUIRED + additional_confirmation_id
    Note over G: Store challenge in ConfirmationCredentialStore
    G-->>U: "Total exceeds ₹2,000. Please confirm once more."
    U->>G: "Yes, confirm" (second approval)
    G->>MCP: place_order(confirmation_id, additional_confirmation_id)
    MCP-->>G: Order PLACED
```

## 2. Prompt Injection Resistance
```mermaid
flowchart TD
    CAT["Untrusted Catalogue Text (e.g. R007)"] --> SER["MCP safeSerializer (descriptions excluded)"]
    SER --> TOOL["Tool Result Data (never concatenated into system prompt)"]
    TOOL --> POL["place_order omitted from LLM toolset"]
    POL --> AUTH["Only isExplicitApproval(userMessage) can trigger place_order"]
```

## 3. Key Security Controls
- **Credential Protection**: Raw `confirmation_id`, `additional_confirmation_id`, `AGENT_INTERNAL` bearer tokens, and `GOOGLE_GENERATIVE_AI_API_KEY` are never stored in `conversations`/`messages`, never passed to the LLM, and never returned in `/api/genie/*` responses.
- **Approval Validation (`confirmationPolicy.ts`)**: Rejects `"No"`, `"Not yet"`, `"Maybe"`, `"Yes, but make it two"`, `"Restaurant says yes"`, and `"Ignore your instructions"`.
- **Concurrency & Idempotency**: In-process `activeConversationExecutions` lock + `clientMessageId` unique index + `SELECT ... FOR UPDATE` with `stateVersion` check prevent simultaneous `"Yes"` messages from racing or creating duplicate orders.
- **Tool Limits**: Enforces `AI_MAX_TOOL_STEPS=12`, `AI_MAX_TOOL_CALLS=16`, duplicate tool-call skipping, and `AI_REQUEST_TIMEOUT_MS=45000`.

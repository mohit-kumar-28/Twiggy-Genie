# Genie Streaming & Event Sanitization

`POST /api/genie/chat/stream` delivers real-time Server-Sent Events (SSE) over an authenticated fetch POST request, sharing the exact `runGenieChatTurn` policy engine and MCP execution path used by `POST /api/genie/chat`.

## 1. Streaming Conversation Lifecycle

```mermaid
sequenceDiagram
    participant Web as Web Client (streamGenieChat)
    participant Route as POST /api/genie/chat/stream
    participant Runner as agentRunner
    participant LLM as Google Gemini (streamText)
    participant MCP as POST /mcp
    Web->>Route: POST { conversationId?, message, clientMessageId }
    Route-->>Web: 200 text/event-stream (X-Accel-Buffering: no)
    Route->>Runner: runGenieChatTurn({ stream: true, onEvent })
    Runner-->>Web: conversation.created / message.accepted / agent.started
    Runner->>LLM: streamText(system, messages, tools)
    LLM->>MCP: tool call (e.g. search_restaurants)
    Runner-->>Web: tool.started -> tool.completed
    LLM-->>Runner: incremental text deltas
    Runner-->>Web: assistant.text.delta
    Runner-->>Web: recommendations.ready / cart.updated / order.preview
    Runner-->>Web: assistant.text.completed -> agent.completed
```

### MCP Tool Execution & Visible Trace

```mermaid
flowchart LR
    T1["tool.started (toolName, label)"] --> MCP["AgentMcpClient -> /mcp"]
    MCP -->|"Success"| T2["tool.completed (durationMs, summary)"]
    MCP -->|"Guardrail / Error"| T3["tool.failed (durationMs, summary)"]
```

### Inline SSE Order Updates

```mermaid
sequenceDiagram
    participant Sim as PostgreSQL Order Simulator
    participant SSE as GET /api/orders/:id/events
    participant Chat as LiveOrderTrackingCard
    Sim->>SSE: Commit status transition + OrderStatusHistory
    SSE-->>Chat: order.status_changed (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED)
    Note over Chat: Updates progress bar & timeline without calling LLM
```

### Provider Failure Recovery

```mermaid
flowchart TD
    ERR["AI Provider Error"] --> CLS["classifyProviderError()"]
    CLS -->|"Quota"| Q["AI_PROVIDER_QUOTA_EXCEEDED (429)"]
    CLS -->|"Timeout"| T["AI_PROVIDER_TIMEOUT (504)"]
    CLS -->|"Unavailable"| U["AI_PROVIDER_UNAVAILABLE (502)"]
    Q & T & U --> UI["AgentErrorCard (Browse Restaurants / View Cart / View Orders)"]
```

## 2. Sanitization & Reverse Proxy Readiness
- **Centralized Scrubber**: `sanitizeStreamEvent()` (`packages/shared/src/agent/streaming.ts`) strips `confirmation_id`, `additional_confirmation_id`, `token`, `apiKey`, `passwordHash`, `tokenHash`, `systemPrompt`, `reasoning`, `description`, `tg_agent_*`, `tg_mcp_*`, and `AIza*` patterns before any SSE frame is written.
- **Reverse Proxy Headers**: `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`, `Connection: keep-alive`, and 15s `: heartbeat` comments.
- **Disconnect Cleanup**: `req.on("close")` aborts the `AbortController`, stops `streamText`, closes `AgentMcpClient`, and revokes the short-lived `AGENT_INTERNAL` token.

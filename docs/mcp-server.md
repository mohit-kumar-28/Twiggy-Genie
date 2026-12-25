# Twiggy Genie Remote MCP Server

Twiggy Genie exposes a production-grade remote **Model Context Protocol (MCP)** server over **Streamable HTTP** at `/mcp` using `@modelcontextprotocol/sdk` (`1.32.3`).

## 1. Architecture Overview

```mermaid
flowchart LR
    C["External MCP Client (Inspector / Cursor / SDK)"] -->|"POST /mcp (Bearer Token)"| O["Origin & Payload Guard"]
    O --> R["Rate Limiter (600 req/min)"]
    R --> A["Strict Bearer Auth (EVAL / MCP_BEARER)"]
    A --> S["Stateless McpServer + StreamableHTTPServerTransport"]
    S --> T["8 Registered MCP Tools (Zod Input & Output)"]
    T --> D["Existing Phase 4-7 Commerce Services"]
    D --> P[("PostgreSQL / Prisma")]
```

### Future Genie AI Agent Integration (Phase 9)

```mermaid
flowchart LR
    U["Genie Web Chat"] --> G["Genie AI Agent"]
    G -->|"Authenticated MCP Client"| M["Same /mcp Endpoint"]
    M --> D["Same Commerce Services"]
    D --> P[("PostgreSQL / Prisma")]
```

## 2. Transport & Stateless Session Choice

- **Transport**: `StreamableHTTPServerTransport` (`sessionIdGenerator: undefined`).
- **Why Stateless**: All commerce state (carts, confirmations, orders, profiles, tokens) is durably persisted in PostgreSQL. A stateless per-request `McpServer` + `StreamableHTTPServerTransport` eliminates in-memory session affinity, prevents cross-user mutable state leakage, and scales horizontally behind any load balancer.
- **HTTP Methods**:
  - `POST /mcp`: Handles `initialize`, `notifications/initialized`, `tools/list`, and `tools/call` JSON-RPC requests.
  - `GET /mcp` / `DELETE /mcp`: Return `405 Method Not Allowed` (`Allow: POST`) per the MCP Streamable HTTP stateless specification.

## 3. Authentication & Security Controls

- **Bearer-Only Auth**: Requires `Authorization: Bearer <token>` (`EVAL` or `MCP_BEARER` stored as SHA-256 digests in `api_tokens`). Browser session cookies (`tg_session`) are **never** accepted on `/mcp`. Missing/invalid/expired/revoked tokens return `401` with `WWW-Authenticate: Bearer realm="twiggy-genie-mcp"`.
- **Origin & DNS Rebinding Protection**: Requests including an `Origin` header must match `MCP_ALLOWED_ORIGINS`; non-browser MCP clients omitting `Origin` are permitted.
- **Body Limits, Timeouts & Rate Limits**: Enforces `MCP_MAX_REQUEST_BYTES` (`262144` / `256kb`, returning `413`), `MCP_REQUEST_TIMEOUT_MS` (`30000`), and `MCP_RATE_LIMIT_MAX` (`600` per `60000ms` window).
- **Sanitized Observability**: Logs `{ event: "mcp_request", requestId, tokenType, rpcMethod, statusCode, durationMs }` without raw tokens, cookies, confirmation IDs, or stack traces.

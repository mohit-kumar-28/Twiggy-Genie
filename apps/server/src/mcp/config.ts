export interface McpConfig {
  enabled: boolean;
  baseUrl: string;
  allowedOrigins: string[];
  requestTimeoutMs: number;
  maxRequestBytes: number;
  rateLimitWindowMs: number;
  rateLimitMax: number;
  evalTokenUrl: string;
}

function parsePositiveInt(raw: string | undefined, fallback: number, min = 1): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= min ? n : fallback;
}

export function getMcpConfig(env: NodeJS.ProcessEnv = process.env): McpConfig {
  const enabled = (env.MCP_ENABLED ?? "true").toLowerCase() !== "false";
  const baseUrl = env.MCP_BASE_URL ?? "http://localhost:4000/mcp";
  const originsRaw = env.MCP_ALLOWED_ORIGINS ?? env.FRONTEND_URL ?? "http://localhost:5173";
  const allowedOrigins = originsRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    enabled,
    baseUrl,
    allowedOrigins,
    requestTimeoutMs: parsePositiveInt(env.MCP_REQUEST_TIMEOUT_MS, 30_000, 1_000),
    maxRequestBytes: parsePositiveInt(env.MCP_MAX_REQUEST_BYTES, 262_144, 1_024),
    rateLimitWindowMs: parsePositiveInt(env.MCP_RATE_LIMIT_WINDOW_MS, 60_000, 1_000),
    rateLimitMax: parsePositiveInt(env.MCP_RATE_LIMIT_MAX, 600, 1),
    evalTokenUrl: env.EVAL_TOKEN_URL ?? "http://localhost:4000/api/eval/token"
  };
}

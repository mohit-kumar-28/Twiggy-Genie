export type SupportedAiProvider = "google" | "groq" | "openrouter";

export interface AgentConfig {
  provider: SupportedAiProvider | string;
  googleApiKey: string | undefined;
  groqApiKey: string | undefined;
  openrouterApiKey: string | undefined;
  model: string;
  temperature: number;
  maxToolSteps: number;
  maxToolCalls: number;
  requestTimeoutMs: number;
  maxOutputTokens: number;
  contextMessageLimit: number;
  agentMcpTokenTtlSeconds: number;
  mcpBaseUrl: string;
}

const DEFAULT_MODELS: Record<string, string> = {
  google: "gemini-2.5-flash",
  groq: "llama-3.3-70b-versatile",
  openrouter: "google/gemini-2.5-flash"
};

function parseIntSetting(raw: string | undefined, fallback: number, min = 1): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= min ? n : fallback;
}

function parseFloatSetting(raw: string | undefined, fallback: number, min = 0, max = 2): number {
  if (!raw) return fallback;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

export function getAgentConfig(env: NodeJS.ProcessEnv = process.env): AgentConfig {
  const provider = (env.AI_PROVIDER ?? "google").trim().toLowerCase();
  const googleApiKey = env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() || undefined;
  const groqApiKey = env.GROQ_API_KEY?.trim() || undefined;
  const openrouterApiKey = env.OPENROUTER_API_KEY?.trim() || undefined;
  const defaultModel = DEFAULT_MODELS[provider] ?? "gemini-2.5-flash";

  return {
    provider,
    googleApiKey,
    groqApiKey,
    openrouterApiKey,
    model: env.AI_MODEL?.trim() || defaultModel,
    temperature: parseFloatSetting(env.AI_TEMPERATURE, 0.2, 0, 1),
    maxToolSteps: parseIntSetting(env.AI_MAX_TOOL_STEPS, 12, 1),
    maxToolCalls: parseIntSetting(env.AI_MAX_TOOL_CALLS, 16, 1),
    requestTimeoutMs: parseIntSetting(env.AI_REQUEST_TIMEOUT_MS, 45_000, 1_000),
    maxOutputTokens: parseIntSetting(env.AI_MAX_OUTPUT_TOKENS, 1500, 100),
    contextMessageLimit: parseIntSetting(env.AGENT_CONTEXT_MESSAGE_LIMIT, 20, 2),
    agentMcpTokenTtlSeconds: parseIntSetting(env.AGENT_MCP_TOKEN_TTL_SECONDS, 300, 30),
    mcpBaseUrl:
      env.MCP_INTERNAL_URL?.trim() ||
      env.MCP_BASE_URL?.trim() ||
      `http://127.0.0.1:${env.PORT ?? 4000}/mcp`
  };
}

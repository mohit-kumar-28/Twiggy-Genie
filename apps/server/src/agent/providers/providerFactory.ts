import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { generateText, stepCountIs, streamText, type LanguageModel, type ModelMessage, type ToolSet } from "ai";
import { AppError } from "../../utils/errors.js";
import type { AgentConfig } from "../agent.config.js";

export interface LlmGenerateParams {
  system: string;
  messages: ModelMessage[];
  tools: ToolSet;
  abortSignal?: AbortSignal;
}

export interface LlmGenerateResult {
  text: string;
  inputTokens: number | null;
  outputTokens: number | null;
  cachedInputTokens: number | null;
  modelRequests: number;
}

export interface LlmProvider {
  readonly providerName: string;
  readonly modelName: string;
  generate(params: LlmGenerateParams): Promise<LlmGenerateResult>;
  stream?(
    params: LlmGenerateParams,
    onTextDelta: (delta: string) => void
  ): Promise<LlmGenerateResult>;
}

/**
 * Classifies raw AI provider failures into actionable user-safe AppErrors
 * without exposing API keys or raw upstream response bodies.
 */
export function classifyProviderError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if ((err as { name?: string })?.name === "AbortError") {
    return new AppError(504, "AI_PROVIDER_TIMEOUT", "Genie AI request timed out.");
  }

  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const status =
    typeof err === "object" && err !== null && "statusCode" in err
      ? Number((err as { statusCode?: number }).statusCode)
      : undefined;

  if (
    status === 401 ||
    status === 403 ||
    msg.includes("api key not valid") ||
    msg.includes("invalid api key") ||
    msg.includes("unauthorized")
  ) {
    return new AppError(
      401,
      "AI_PROVIDER_AUTH_FAILED",
      "Configured AI provider credentials were rejected."
    );
  }
  if (
    msg.includes("quota") ||
    msg.includes("free_tier") ||
    msg.includes("exceeded your current quota")
  ) {
    return new AppError(
      429,
      "AI_PROVIDER_QUOTA_EXCEEDED",
      "Genie has reached its current AI usage limit. You can still browse restaurants, manage your cart, and place orders."
    );
  }
  if (status === 429 || msg.includes("rate limit") || msg.includes("too many requests")) {
    return new AppError(
      429,
      "AI_PROVIDER_RATE_LIMITED",
      "Genie AI is temporarily rate-limited. Please wait a moment and try again."
    );
  }
  if (
    status === 404 ||
    (msg.includes("model") && (msg.includes("not found") || msg.includes("does not exist") || msg.includes("not supported")))
  ) {
    return new AppError(
      502,
      "AI_MODEL_UNAVAILABLE",
      "The configured AI model is currently unavailable."
    );
  }
  if (msg.includes("timeout") || msg.includes("timed out")) {
    return new AppError(504, "AI_PROVIDER_TIMEOUT", "Genie AI request timed out.");
  }

  return new AppError(
    502,
    "AI_PROVIDER_UNAVAILABLE",
    "Genie AI could not process your request right now. You can still browse restaurants and manage your cart."
  );
}

/**
 * Shared Vercel AI SDK provider adapter supporting generateText and streamText
 * across Google Gemini, Groq, and OpenRouter.
 */
class AiSdkLlmProvider implements LlmProvider {
  public readonly providerName: string;
  public readonly modelName: string;
  private readonly modelFactory: () => LanguageModel;
  private readonly config: AgentConfig;

  constructor(providerName: string, config: AgentConfig, modelFactory: () => LanguageModel) {
    this.providerName = providerName;
    this.modelName = config.model;
    this.config = config;
    this.modelFactory = modelFactory;
  }

  async generate(params: LlmGenerateParams): Promise<LlmGenerateResult> {
    const result = await generateText({
      model: this.modelFactory(),
      system: params.system,
      messages: params.messages,
      tools: params.tools,
      stopWhen: stepCountIs(this.config.maxToolSteps),
      temperature: this.config.temperature,
      maxOutputTokens: this.config.maxOutputTokens,
      maxRetries: 1,
      abortSignal: params.abortSignal
    });

    const usage = result.totalUsage;
    return {
      text: result.text ?? "",
      inputTokens: typeof usage?.inputTokens === "number" ? usage.inputTokens : null,
      outputTokens: typeof usage?.outputTokens === "number" ? usage.outputTokens : null,
      cachedInputTokens:
        typeof usage?.inputTokenDetails?.cacheReadTokens === "number"
          ? usage.inputTokenDetails.cacheReadTokens
          : null,
      modelRequests: Array.isArray(result.steps) ? Math.max(1, result.steps.length) : 1
    };
  }

  async stream(
    params: LlmGenerateParams,
    onTextDelta: (delta: string) => void
  ): Promise<LlmGenerateResult> {
    const result = streamText({
      model: this.modelFactory(),
      system: params.system,
      messages: params.messages,
      tools: params.tools,
      stopWhen: stepCountIs(this.config.maxToolSteps),
      temperature: this.config.temperature,
      maxOutputTokens: this.config.maxOutputTokens,
      maxRetries: 1,
      abortSignal: params.abortSignal
    });

    let fullText = "";
    for await (const delta of result.textStream) {
      if (delta) {
        fullText += delta;
        onTextDelta(delta);
      }
    }

    const [usage, steps] = await Promise.all([result.totalUsage, result.steps]);
    return {
      text: fullText,
      inputTokens: typeof usage?.inputTokens === "number" ? usage.inputTokens : null,
      outputTokens: typeof usage?.outputTokens === "number" ? usage.outputTokens : null,
      cachedInputTokens:
        typeof usage?.inputTokenDetails?.cacheReadTokens === "number"
          ? usage.inputTokenDetails.cacheReadTokens
          : null,
      modelRequests: Array.isArray(steps) ? Math.max(1, steps.length) : 1
    };
  }
}

export function isProviderCredentialConfigured(config: AgentConfig): boolean {
  if (config.provider === "google") return Boolean(config.googleApiKey);
  if (config.provider === "groq") return Boolean(config.groqApiKey);
  if (config.provider === "openrouter") return Boolean(config.openrouterApiKey);
  return false;
}

export function createLlmProvider(config: AgentConfig): LlmProvider {
  if (config.provider === "google") {
    if (!config.googleApiKey) {
      throw new AppError(
        503,
        "AI_PROVIDER_NOT_CONFIGURED",
        "AI provider credentials (GOOGLE_GENERATIVE_AI_API_KEY) are not configured on the server."
      );
    }
    const google = createGoogleGenerativeAI({ apiKey: config.googleApiKey });
    return new AiSdkLlmProvider("google", config, () => google(config.model));
  }

  if (config.provider === "groq") {
    if (!config.groqApiKey) {
      throw new AppError(
        503,
        "AI_PROVIDER_NOT_CONFIGURED",
        "AI provider credentials (GROQ_API_KEY) are not configured on the server."
      );
    }
    const groq = createGroq({ apiKey: config.groqApiKey });
    return new AiSdkLlmProvider("groq", config, () => groq(config.model));
  }

  if (config.provider === "openrouter") {
    if (!config.openrouterApiKey) {
      throw new AppError(
        503,
        "AI_PROVIDER_NOT_CONFIGURED",
        "AI provider credentials (OPENROUTER_API_KEY) are not configured on the server."
      );
    }
    const openrouter = createOpenAICompatible({
      name: "openrouter",
      baseURL: "https://openrouter.ai/api/v1",
      apiKey: config.openrouterApiKey
    });
    return new AiSdkLlmProvider("openrouter", config, () => openrouter(config.model));
  }

  throw new AppError(
    500,
    "UNSUPPORTED_AI_PROVIDER",
    `Unsupported AI_PROVIDER '${config.provider}'. Supported values: google, groq, openrouter.`
  );
}

import type { GenieUsageMetrics } from "@twiggy-genie/shared";

/**
 * Computes estimated USD cost when configurable per-1M token pricing env vars
 * are provided; otherwise returns null (never claims zero cost without evidence).
 */
export function computeUsageMetrics(params: {
  provider: string;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  cachedInputTokens: number | null;
  modelRequests: number;
  toolCalls: number;
  latencyMs: number;
}): GenieUsageMetrics {
  const inPricePer1M = Number.parseFloat(process.env.AI_INPUT_COST_PER_1M_USD ?? "");
  const outPricePer1M = Number.parseFloat(process.env.AI_OUTPUT_COST_PER_1M_USD ?? "");

  let estimatedCostUsd: number | null = null;
  if (
    Number.isFinite(inPricePer1M) &&
    Number.isFinite(outPricePer1M) &&
    params.inputTokens !== null &&
    params.outputTokens !== null
  ) {
    const cost =
      (params.inputTokens / 1_000_000) * inPricePer1M +
      (params.outputTokens / 1_000_000) * outPricePer1M;
    estimatedCostUsd = Math.round(cost * 1_000_000) / 1_000_000;
  }

  return {
    provider: params.provider,
    model: params.model,
    inputTokens: params.inputTokens,
    outputTokens: params.outputTokens,
    cachedInputTokens: params.cachedInputTokens,
    modelRequests: params.modelRequests,
    toolCalls: params.toolCalls,
    latencyMs: params.latencyMs,
    estimatedCostUsd
  };
}

import { z } from "zod";
import { AgentConversationStateSchema } from "./contracts.js";

export const GENIE_STREAM_EVENT_TYPES = [
  "conversation.created",
  "message.accepted",
  "agent.started",
  "agent.status",
  "tool.started",
  "tool.completed",
  "tool.failed",
  "assistant.text.delta",
  "assistant.text.completed",
  "recommendations.ready",
  "clarification.required",
  "cart.updated",
  "order.preview",
  "order.additional_confirmation_required",
  "order.placed",
  "order.tracking",
  "order.cancelled",
  "agent.error",
  "agent.completed"
] as const;

export type GenieStreamEventType = (typeof GENIE_STREAM_EVENT_TYPES)[number];

export const GenieStreamEventSchema = z.object({
  type: z.enum(GENIE_STREAM_EVENT_TYPES),
  eventId: z.string(),
  conversationId: z.string(),
  messageId: z.string().optional(),
  sequence: z.number().int().positive(),
  timestamp: z.string(),
  data: z.record(z.unknown())
});

export type GenieStreamEvent = z.infer<typeof GenieStreamEventSchema>;

export interface GenieStreamCompletedPayload {
  conversationId: string;
  messageId: string;
  state: z.infer<typeof AgentConversationStateSchema>;
  suggestions: string[];
  timeToFirstEventMs: number | null;
  timeToFirstTokenMs: number | null;
  latencyMs: number;
  usage: {
    provider: string;
    model: string;
    inputTokens: number | null;
    outputTokens: number | null;
    cachedInputTokens: number | null;
    modelRequests: number;
    toolCalls: number;
    latencyMs: number;
    estimatedCostUsd: number | null;
  };
}

const FORBIDDEN_KEYS = new Set([
  "confirmation_id",
  "confirmationId",
  "additional_confirmation_id",
  "additionalConfirmationId",
  "token",
  "rawToken",
  "tokenHash",
  "passwordHash",
  "apiKey",
  "googleApiKey",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "systemPrompt",
  "reasoning",
  "description"
]);

function scrubSecrets(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(scrubSecrets);
  }
  if (value !== null && typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      clean[k] = scrubSecrets(v);
    }
    return clean;
  }
  if (typeof value === "string") {
    return value
      .replace(/tg_agent_[A-Za-z0-9_-]+/g, "[REDACTED_TOKEN]")
      .replace(/tg_mcp_[A-Za-z0-9_-]+/g, "[REDACTED_TOKEN]")
      .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_API_KEY]");
  }
  return value;
}

/**
 * Validates and scrubs any outgoing Genie SSE event to guarantee credentials,
 * confirmation IDs, API keys, and untrusted descriptions never reach the browser.
 */
export function sanitizeStreamEvent(event: GenieStreamEvent): GenieStreamEvent {
  const scrubbedData = scrubSecrets(event.data) as Record<string, unknown>;
  return GenieStreamEventSchema.parse({
    ...event,
    data: scrubbedData
  });
}

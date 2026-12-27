import { z } from "zod";

export const AGENT_CONVERSATION_STATES = [
  "IDLE",
  "SEARCHING",
  "SHOWING_RESULTS",
  "AWAITING_CLARIFICATION",
  "AWAITING_SELECTION",
  "CART_UPDATED",
  "AWAITING_CART_REPLACEMENT",
  "AWAITING_ORDER_CONFIRMATION",
  "AWAITING_HIGH_VALUE_CONFIRMATION",
  "AWAITING_CANCELLATION_CONFIRMATION",
  "ORDER_PLACED",
  "TRACKING_ORDER",
  "ORDER_CANCELLED",
  "RECOVERABLE_ERROR"
] as const;

export type AgentConversationState = (typeof AGENT_CONVERSATION_STATES)[number];
export const AgentConversationStateSchema = z.enum(AGENT_CONVERSATION_STATES);

export const PENDING_ACTION_TYPES = [
  "ORDER_CONFIRMATION",
  "HIGH_VALUE_CONFIRMATION",
  "CART_REPLACEMENT",
  "CANCELLATION_CONFIRMATION",
  "CLARIFICATION"
] as const;

export type PendingActionType = (typeof PENDING_ACTION_TYPES)[number];

export const CreateConversationRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional()
  })
  .strict()
  .default({});

export type CreateConversationRequest = z.infer<typeof CreateConversationRequestSchema>;

export const GenieChatRequestSchema = z
  .object({
    conversationId: z.string().trim().min(1).max(64).optional(),
    message: z
      .string()
      .trim()
      .min(1, "Message cannot be empty.")
      .max(2000, "Message must be 2000 characters or fewer."),
    clientMessageId: z.string().trim().min(1).max(64).optional()
  })
  .strict();

export type GenieChatRequest = z.infer<typeof GenieChatRequestSchema>;

export type GenieToolStatus =
  | "running"
  | "success"
  | "rejected"
  | "error"
  | "cancelled"
  | "timed_out";

export interface GenieToolTraceItem {
  toolName: string;
  status: GenieToolStatus;
  label: string;
  durationMs: number;
  summary: string;
  errorCode?: string;
}

export interface GenieDisplayedDish {
  dish_id: string;
  restaurant_id: string;
  restaurant_name: string;
  name: string;
  price_paise: number;
  estimated_total_paise?: number;
  rating?: number;
  cuisine?: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  known_allergens: string[];
  estimated_delivery_minutes: number;
  is_available?: boolean;
  is_open?: boolean;
  can_order_now?: boolean;
  eligibility_status?: "ELIGIBLE" | "INELIGIBLE";
  rank?: number;
  recommendation_set_id?: string;
}

export interface GenieConversationConstraints {
  diet?: "veg" | "nonveg" | "jain" | "eggetarian";
  excludeAllergens: string[];
  budgetPaise?: number;
  budgetInclusive?: boolean;
  maxEtaMinutes?: number;
  minSpice?: number;
  maxSpice?: number;
}

export interface GenieStructuredContext {
  activeRestaurantId?: string;
  selectedDishId?: string;
  lastRecommendedDishes: GenieDisplayedDish[];
  currentCartVersion?: number;
  lastOrderId?: string;
  constraints: GenieConversationConstraints;
}

export interface GenieUsageMetrics {
  provider: string;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  cachedInputTokens: number | null;
  modelRequests: number;
  toolCalls: number;
  latencyMs: number;
  estimatedCostUsd: number | null;
}

export interface GenieChatResponseData {
  conversationId: string;
  messageId: string;
  message: {
    role: "ASSISTANT";
    content: string;
  };
  state: AgentConversationState;
  requiresUserInput: boolean;
  suggestions: string[];
  toolTrace: GenieToolTraceItem[];
  recommendations: GenieDisplayedDish[] | null;
  cart: Record<string, unknown> | null;
  orderPreview: Record<string, unknown> | null;
  order: Record<string, unknown> | null;
  tracking: Record<string, unknown> | null;
  usage: GenieUsageMetrics;
}

export interface GenieConversationSummary {
  id: string;
  title: string | null;
  status: string;
  state: AgentConversationState;
  lastMessageAt: string;
  createdAt: string;
  messageCount: number;
}

export interface GenieMessageView {
  id: string;
  role: "USER" | "ASSISTANT" | "TOOL" | "SYSTEM";
  content: string;
  sequence: number;
  toolName: string | null;
  createdAt: string;
  metadata: Record<string, unknown> | null;
}

export interface GenieConversationDetail {
  id: string;
  title: string | null;
  status: string;
  state: AgentConversationState;
  stateVersion: number;
  lastMessageAt: string;
  structuredContext: GenieStructuredContext | null;
  messages: GenieMessageView[];
}

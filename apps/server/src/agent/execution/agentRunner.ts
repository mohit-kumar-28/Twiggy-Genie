import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import {
  CancelOrderMcpInputSchema,
  TrackOrderMcpInputSchema,
  ViewCartMcpInputSchema,
  paiseToRupees,
  sanitizeStreamEvent,
  type AgentConversationState,
  type GenieChatRequest,
  type GenieChatResponseData,
  type GenieDisplayedDish,
  type GenieStreamEvent,
  type GenieStreamEventType,
  type GenieStructuredContext,
  type GenieToolTraceItem,
  type PendingActionType
} from "@twiggy-genie/shared";
import { z } from "zod";
import { tool, type ModelMessage, type ToolSet } from "ai";
import { resolveEffectiveBudgetPair } from "../../modules/discovery/effectiveConstraints.service.js";
import { AppError, ConflictError, NotFoundError } from "../../utils/errors.js";
import { getAgentConfig, type AgentConfig } from "../agent.config.js";
import {
  createConversation,
  findDuplicateClientMessage,
  persistConversationTurn
} from "../conversation/conversation.service.js";
import {
  issueInternalAgentToken,
  revokeInternalAgentToken
} from "../mcp/agentCredential.service.js";
import { AgentMcpClient, type McpToolInvocationResult } from "../mcp/agentMcpClient.js";
import { isAgentDiagnosticsEnabled, logGenieEvent } from "../metrics/agentLogger.js";
import { computeUsageMetrics } from "../metrics/agentMetrics.js";
import { isExplicitApproval, isExplicitRejection } from "../policies/confirmationPolicy.js";
import { confirmationCredentialStore } from "../policies/confirmationStore.js";
import { mergeConstraints, parseNaturalConstraints } from "../policies/constraintPolicy.js";
import { parseQuantityCommand } from "../policies/quantityPolicy.js";
import {
  detectExplicitRestrictionConflict,
  isActionableFoodRequest,
  validateAssistantResponseSafety
} from "../policies/responseSafety.service.js";
import { buildGenieSystemPrompt } from "../prompts/systemPrompt.js";
import {
  classifyProviderError,
  createLlmProvider,
  type LlmProvider
} from "../providers/providerFactory.js";


const POLICY_REJECTION_CODES = new Set([
  "BUDGET_EXCEEDED",
  "ALLERGEN_CONFLICT",
  "DIET_CONFLICT",
  "RESTAURANT_CLOSED",
  "DISH_UNAVAILABLE",
  "CART_RESTAURANT_CONFLICT",
  "APPROVAL_REQUIRED",
  "VALIDATION_ERROR",
  "CANCELLATION_NOT_ALLOWED"
]);

const TOOL_LABELS: Record<string, string> = {
  search_restaurants: "Searching restaurants",
  get_menu: "Checking menu",
  add_to_cart: "Updating your cart",
  view_cart: "Reviewing your cart",
  preview_order: "Preparing order preview",
  place_order: "Placing your order",
  track_order: "Checking delivery status",
  cancel_order: "Cancelling your order"
};

const READ_ONLY_MCP_TOOLS = new Set([
  "search_restaurants",
  "get_menu",
  "view_cart",
  "track_order"
]);

const AgentDietEnum = z.enum(["veg", "nonveg", "jain", "eggetarian"]);

// Compact LLM-facing input schemas: omit address_id (derived server-side) and trim verbose metadata
const AgentSearchRestaurantsInputSchema = z.object({
  query: z.string().trim().max(120).optional(),
  city: z.string().trim().max(40).optional(),
  cuisine: z.string().trim().max(60).optional(),
  diet: AgentDietEnum.optional(),
  jain_friendly: z.boolean().optional(),
  exclude_allergens: z.array(z.string().trim().min(1).max(32)).max(10).optional(),
  max_price: z.number().nonnegative().max(100000).optional(),
  budget: z.number().nonnegative().max(100000).optional(),
  min_spice: z.number().int().min(0).max(5).optional(),
  max_spice: z.number().int().min(0).max(5).optional(),
  max_eta_minutes: z.number().int().positive().max(180).optional(),
  open_only: z.boolean().optional(),
  sort_by: z.enum(["relevance", "rating", "price_asc", "price_desc", "eta", "less_spicy"]).optional(),
  limit: z.number().int().positive().max(10).optional()
});

const AgentGetMenuInputSchema = z.object({
  restaurant_id: z.string().trim().min(1).max(64),
  query: z.string().trim().max(120).optional(),
  diet: AgentDietEnum.optional(),
  jain_friendly: z.boolean().optional(),
  exclude_allergens: z.array(z.string().trim().min(1).max(32)).max(10).optional(),
  max_price: z.number().nonnegative().max(100000).optional(),
  available_only: z.boolean().optional(),
  limit: z.number().int().positive().max(15).optional()
});

const AgentAddToCartInputSchema = z.object({
  operation: z.enum(["add", "set_quantity", "remove", "substitute"]).optional().default("add"),
  dish_id: z.string().trim().min(1).max(64).optional(),
  quantity: z.number().int().positive().max(20).optional(),
  item_id: z.string().trim().min(1).max(64).optional(),
  replacement_dish_id: z.string().trim().min(1).max(64).optional()
});

const AgentPreviewOrderInputSchema = z.object({});

export interface PartialAgentTelemetry {
  toolTrace: GenieToolTraceItem[];
  toolCalls: number;
  successfulToolCalls: number;
  rejectedToolCalls: number;
  failedToolCalls: number;
  cachedToolHits: number;
  recommendations: GenieDisplayedDish[];
}

function projectSearchResultForLlm(structured: Record<string, unknown>): Record<string, unknown> {
  if (structured.success === false) {
    return structured;
  }
  const eligible = (structured.eligible_dishes as Array<Record<string, unknown>> | undefined) ?? [];
  const compactDishes = eligible.slice(0, 3).map((d) => ({
    dish_id: d.dish_id,
    name: d.dish_name,
    restaurant_id: d.restaurant_id,
    restaurant: d.restaurant_name,
    price_paise: d.price_paise,
    veg_type: d.veg_type,
    jain: d.jain_friendly,
    spice: d.spice_level,
    allergens: d.allergens,
    eta_m: d.delivery_eta_minutes
  }));
  return {
    success: true,
    city: structured.city,
    eligible_count: structured.eligible_dish_count,
    no_result_reason: structured.no_result_reason ?? null,
    eligible_dishes: compactDishes
  };
}

function canonicalizeValue(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(canonicalizeValue);
  if (val && typeof val === "object") {
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(val as Record<string, unknown>).sort()) {
      const v = (val as Record<string, unknown>)[k];
      if (v !== undefined) sorted[k] = canonicalizeValue(v);
    }
    return sorted;
  }
  return val;
}

export function canonicalizeToolArgs(args: Record<string, unknown>): string {
  return JSON.stringify(canonicalizeValue(args));
}

export function computeContextualSuggestions(params: {
  state: AgentConversationState;
  hasRecommendations: boolean;
  lastToolErrorCode?: string | null;
  noResultReason?: string | null;
}): string[] {
  const { state, hasRecommendations, lastToolErrorCode, noResultReason } = params;

  if (state === "AWAITING_ORDER_CONFIRMATION") {
    return ["Yes, place it", "Edit cart", "Cancel preview"];
  }
  if (state === "AWAITING_HIGH_VALUE_CONFIRMATION") {
    return ["Yes, confirm", "Cancel"];
  }
  if (state === "AWAITING_CANCELLATION_CONFIRMATION") {
    return ["Yes, cancel order", "Keep order"];
  }
  if (state === "AWAITING_CART_REPLACEMENT") {
    return ["Replace cart", "Keep current cart"];
  }
  if (lastToolErrorCode === "BUDGET_EXCEEDED") {
    return ["Show cheaper options", "View cart", "Check my budget"];
  }
  if (lastToolErrorCode === "RESTAURANT_CLOSED" || noResultReason === "NO_OPEN_RESTAURANTS") {
    return ["Find open restaurants", "Show available alternatives", "Browse restaurants"];
  }
  if (lastToolErrorCode === "DISH_UNAVAILABLE" || noResultReason) {
    return ["Show open restaurants", "Change search preferences"];
  }
  if (state === "SHOWING_RESULTS" && hasRecommendations) {
    return ["Add the first one", "Show cheaper options", "Show less spicy options"];
  }
  if (state === "CART_UPDATED") {
    return ["Make it two", "View cart", "Review order"];
  }
  if (state === "ORDER_PLACED" || state === "TRACKING_ORDER") {
    return ["Track order", "View order details"];
  }
  return [];
}

const activeConversationExecutions = new Set<string>();

export interface AgentRunnerDependencies {
  prisma: PrismaClient;
  config?: AgentConfig;
  provider?: LlmProvider;
  mcpClientFactory?: (mcpBaseUrl: string, rawToken: string) => AgentMcpClient;
  clock?: () => Date;
  stream?: boolean;
  onEvent?: (event: GenieStreamEvent) => void;
  abortSignal?: AbortSignal;
}

function buildEmptyContext(
  profile: { diet: "veg" | "nonveg" | "jain" | "eggetarian"; allergens: string[]; defaultBudgetPaise: number | null }
): GenieStructuredContext {
  return {
    lastRecommendedDishes: [],
    constraints: {
      diet: profile.diet,
      excludeAllergens: [...profile.allergens],
      ...(profile.defaultBudgetPaise !== null
        ? { budgetPaise: profile.defaultBudgetPaise, budgetInclusive: true }
        : {})
    }
  };
}

function formatPreviewMessage(preview: Record<string, unknown>): string {
  const rest = preview.restaurant as { name?: string } | undefined;
  const items = (preview.items as Array<{ quantity: number; name: string; line_total_paise: number }>) ?? [];
  const pricing = preview.pricing as {
    delivery_fee_paise?: number;
    tax_paise?: number;
    total_amount_paise?: number;
  };
  const eta = preview.estimated_delivery_minutes as number | undefined;
  const requiresHighVal = Boolean(preview.requires_additional_confirmation);

  const lines = [
    `Here's your order preview from **${rest?.name ?? "Restaurant"}**:`,
    ...items.map(
      (i) => `- ${i.quantity} × ${i.name} — ₹${paiseToRupees(i.line_total_paise)}`
    ),
    `Delivery fee: ₹${paiseToRupees(pricing?.delivery_fee_paise ?? 0)} | Taxes: ₹${paiseToRupees(pricing?.tax_paise ?? 0)}`,
    `**Total: ₹${paiseToRupees(pricing?.total_amount_paise ?? 0)}**${eta ? ` · Estimated delivery: ${eta} minutes` : ""}`,
    requiresHighVal
      ? "Note: Because this order exceeds ₹2,000, a second confirmation will be required after you approve. Would you like me to place this order?"
      : "Would you like me to place this order?"
  ];
  return lines.join("\n");
}

export async function runGenieChatTurn(
  deps: AgentRunnerDependencies,
  userId: string,
  input: GenieChatRequest
): Promise<GenieChatResponseData> {
  const startMs = performance.now();
  const now = deps.clock ? deps.clock() : new Date();
  const config = deps.config ?? getAgentConfig();

  // 1. Resolve or create conversation
  let conversationId = input.conversationId;
  let createdNewConversation = false;
  if (!conversationId) {
    const created = await createConversation(deps.prisma, userId, input.message.slice(0, 60));
    conversationId = created.id;
    createdNewConversation = true;
  }

  let eventSequence = 0;
  let timeToFirstEventMs: number | null = null;
  let timeToFirstTokenMs: number | null = null;
  const emit = (
    type: GenieStreamEventType,
    data: Record<string, unknown>,
    messageId?: string
  ) => {
    if (!deps.onEvent) return;
    eventSequence += 1;
    if (timeToFirstEventMs === null) {
      timeToFirstEventMs = Math.round(performance.now() - startMs);
    }
    const safeEvent = sanitizeStreamEvent({
      type,
      eventId: randomUUID(),
      conversationId: conversationId!,
      ...(messageId ? { messageId } : {}),
      sequence: eventSequence,
      timestamp: new Date().toISOString(),
      data
    });
    deps.onEvent(safeEvent);
  };

  if (createdNewConversation) {
    emit("conversation.created", { conversationId });
  }
  emit("message.accepted", {
    clientMessageId: input.clientMessageId ?? null
  });
  emit("agent.started", { conversationId });

  // 2. Idempotency check for retried clientMessageId
  if (input.clientMessageId) {
    const dup = await findDuplicateClientMessage(
      deps.prisma,
      conversationId,
      input.clientMessageId
    );
    if (dup) {
      throw new ConflictError(
        "This message has already been processed.",
        "DUPLICATE_CLIENT_MESSAGE"
      );
    }
  }

  if (activeConversationExecutions.has(conversationId)) {
    throw new ConflictError(
      "Genie is already processing a message in this conversation.",
      "CONVERSATION_BUSY"
    );
  }
  activeConversationExecutions.add(conversationId);

  let internalTokenId: string | null = null;
  let mcpClient: AgentMcpClient | null = null;

  try {
    const [conversation, profile] = await Promise.all([
      deps.prisma.conversation.findFirst({
        where: { id: conversationId, userId, status: "ACTIVE" },
        include: {
          messages: {
            orderBy: { sequence: "desc" },
            take: config.contextMessageLimit
          }
        }
      }),
      deps.prisma.userProfile.findUniqueOrThrow({ where: { userId } })
    ]);

    if (!conversation) {
      throw new NotFoundError("Conversation not found.", "CONVERSATION_NOT_FOUND");
    }

    const existingContext: GenieStructuredContext =
      (conversation.structuredContext as GenieStructuredContext | null) ??
      buildEmptyContext(profile);

    // 3. Deterministic constraint extraction & merge (never weakens saved profile)
    const parsedConstraints = parseNaturalConstraints(input.message);
    const parsedQuantity = parseQuantityCommand(input.message);
    const mergedConstraints = mergeConstraints(
      profile,
      existingContext.constraints,
      parsedConstraints
    );
    const nextContext: GenieStructuredContext = {
      ...existingContext,
      constraints: mergedConstraints
    };

    // 4. Issue short-lived user-bound AGENT_INTERNAL bearer token & connect MCP client
    const issued = await issueInternalAgentToken(
      deps.prisma,
      userId,
      config.agentMcpTokenTtlSeconds
    );
    internalTokenId = issued.tokenId;
    mcpClient = deps.mcpClientFactory
      ? deps.mcpClientFactory(config.mcpBaseUrl, issued.rawToken)
      : new AgentMcpClient(config.mcpBaseUrl, issued.rawToken);

    const correlationId = randomUUID();
    const toolTrace: GenieToolTraceItem[] = [];
    let latestCart: Record<string, unknown> | null = null;
    let latestPreview: Record<string, unknown> | null = null;
    let latestOrder: Record<string, unknown> | null = null;
    let latestTracking: Record<string, unknown> | null = null;
    let latestRecommendations: GenieDisplayedDish[] | null = null;
    const getLatestRecommendations = (): GenieDisplayedDish[] | null => latestRecommendations;
    let lastToolErrorCode: string | null = null;
    let lastNoResultReason: string | null = null;

    let nextState: AgentConversationState =
      (conversation.state as AgentConversationState) || "IDLE";
    let pendingActionType = conversation.pendingActionType as PendingActionType | null;
    let pendingActionPayload =
      (conversation.pendingActionPayload as Record<string, unknown> | null) ?? null;
    let pendingActionExpiresAt = conversation.pendingActionExpiresAt;

    const invokeMcp = async (
      name: string,
      args: Record<string, unknown>
    ) => {
      const label = TOOL_LABELS[name] ?? name;
      emit("tool.started", { toolName: name, label });
      const res = await mcpClient!.callTool(name, args);
      const summary = res.text.slice(0, 180);
      const errCode = res.isError
        ? (res.structuredContent.error as { code?: string } | undefined)?.code ?? "TOOL_ERROR"
        : undefined;
      const traceStatus: GenieToolTraceItem["status"] = !res.isError
        ? "success"
        : errCode && POLICY_REJECTION_CODES.has(errCode)
          ? "rejected"
          : errCode === "TIMEOUT" || errCode === "TOOL_TIMEOUT"
            ? "timed_out"
            : "error";
      toolTrace.push({
        toolName: name,
        status: traceStatus,
        label,
        durationMs: res.durationMs,
        summary,
        ...(errCode ? { errorCode: errCode } : {})
      });
      emit(res.isError ? "tool.failed" : "tool.completed", {
        toolName: name,
        label,
        status: traceStatus,
        ...(errCode ? { errorCode: errCode } : {}),
        durationMs: res.durationMs,
        summary
      });
      if (res.isError) {
        logGenieEvent({
          event: "genie_tool_rejected",
          correlationId,
          tool: name,
          success: false,
          errorCode: errCode ?? "TOOL_ERROR",
          durationMs: res.durationMs
        });
      } else {
        logGenieEvent({
          event: "genie_tool_completed",
          correlationId,
          tool: name,
          transportStatus: 200,
          success: true,
          eligibleDishCount:
            typeof res.structuredContent.eligible_dish_count === "number"
              ? res.structuredContent.eligible_dish_count
              : undefined,
          durationMs: res.durationMs,
          ...(isAgentDiagnosticsEnabled()
            ? { appliedConstraints: res.structuredContent.applied_constraints }
            : {})
        });
      }
      return res;
    };

    // Check unsupported allergen warning
    if (parsedConstraints.unsupportedAllergens.length > 0) {
      const list = parsedConstraints.unsupportedAllergens.join(", ");
      const assistantMessage = `I cannot reliably verify "${list}" allergen safety from the current catalogue data (which tracks gluten, tree nuts, peanuts, soy, dairy, eggs, and shellfish). To stay safe, I haven't placed an order for that restriction.`;
      const { assistantMessageId } = await persistConversationTurn({
        prisma: deps.prisma,
        userId,
        conversationId,
        expectedStateVersion: conversation.stateVersion,
        userMessage: input.message,
        clientMessageId: input.clientMessageId,
        assistantMessage,
        nextState: "RECOVERABLE_ERROR",
        structuredContext: nextContext,
        pendingActionType: null,
        pendingActionPayload: null,
        pendingActionExpiresAt: null,
        assistantMetadata: { toolTrace }
      });

      return {
        conversationId,
        messageId: assistantMessageId,
        message: { role: "ASSISTANT", content: assistantMessage },
        state: "RECOVERABLE_ERROR",
        requiresUserInput: true,
        suggestions: ["Show safe options using my saved profile"],
        toolTrace,
        recommendations: null,
        cart: null,
        orderPreview: null,
        order: null,
        tracking: null,
        usage: computeUsageMetrics({
          provider: config.provider,
          model: config.model,
          inputTokens: null,
          outputTokens: null,
          cachedInputTokens: null,
          modelRequests: 0,
          toolCalls: toolTrace.length,
          latencyMs: Math.round(performance.now() - startMs)
        })
      };
    }

    // Reject invalid cart quantities (zero, negative, fractional, > 20) deterministically
    if (parsedQuantity.isInvalidQuantity) {
      const assistantMessage =
        parsedQuantity.invalidReason ??
        "Please enter a valid whole-number dish quantity between 1 and 20.";
      const { assistantMessageId } = await persistConversationTurn({
        prisma: deps.prisma,
        userId,
        conversationId,
        expectedStateVersion: conversation.stateVersion,
        userMessage: input.message,
        clientMessageId: input.clientMessageId,
        assistantMessage,
        nextState: "RECOVERABLE_ERROR",
        structuredContext: nextContext,
        pendingActionType: null,
        pendingActionPayload: null,
        pendingActionExpiresAt: null,
        assistantMetadata: { toolTrace }
      });

      emit("assistant.text.completed", { text: assistantMessage }, assistantMessageId);
      return {
        conversationId,
        messageId: assistantMessageId,
        message: { role: "ASSISTANT", content: assistantMessage },
        state: "RECOVERABLE_ERROR",
        requiresUserInput: true,
        suggestions: ["View cart", "Search restaurants"],
        toolTrace,
        recommendations: null,
        cart: null,
        orderPreview: null,
        order: null,
        tracking: null,
        usage: computeUsageMetrics({
          provider: config.provider,
          model: config.model,
          inputTokens: null,
          outputTokens: null,
          cachedInputTokens: null,
          modelRequests: 0,
          toolCalls: 0,
          latencyMs: Math.round(performance.now() - startMs)
        })
      };
    }

    // 5. Deterministic Pending-Action Handling (NEVER delegated to LLM)
    if (pendingActionType) {
      const isExpired =
        pendingActionExpiresAt !== null && now.getTime() >= pendingActionExpiresAt.getTime();

      if (isExplicitApproval(input.message)) {
        if (isExpired) {
          confirmationCredentialStore.delete(userId, conversationId);
          const assistantMessage =
            "Your pending confirmation has expired. Would you like me to generate a fresh order preview?";
          const { assistantMessageId } = await persistConversationTurn({
            prisma: deps.prisma,
            userId,
            conversationId,
            expectedStateVersion: conversation.stateVersion,
            userMessage: input.message,
            clientMessageId: input.clientMessageId,
            assistantMessage,
            nextState: "RECOVERABLE_ERROR",
            structuredContext: nextContext,
            pendingActionType: null,
            pendingActionPayload: null,
            pendingActionExpiresAt: null,
            assistantMetadata: { toolTrace }
          });

          return {
            conversationId,
            messageId: assistantMessageId,
            message: { role: "ASSISTANT", content: assistantMessage },
            state: "RECOVERABLE_ERROR",
            requiresUserInput: true,
            suggestions: ["Preview my order again"],
            toolTrace,
            recommendations: null,
            cart: null,
            orderPreview: null,
            order: null,
            tracking: null,
            usage: computeUsageMetrics({
              provider: config.provider,
              model: config.model,
              inputTokens: null,
              outputTokens: null,
              cachedInputTokens: null,
              modelRequests: 0,
              toolCalls: toolTrace.length,
              latencyMs: Math.round(performance.now() - startMs)
            })
          };
        }

        if (
          pendingActionType === "ORDER_CONFIRMATION" ||
          pendingActionType === "HIGH_VALUE_CONFIRMATION"
        ) {
          const cred = confirmationCredentialStore.get(userId, conversationId, now.getTime());
          if (!cred) {
            const assistantMessage =
              "Your order preview credential is no longer active. Please ask me to preview your order again before placing it.";
            const { assistantMessageId } = await persistConversationTurn({
              prisma: deps.prisma,
              userId,
              conversationId,
              expectedStateVersion: conversation.stateVersion,
              userMessage: input.message,
              clientMessageId: input.clientMessageId,
              assistantMessage,
              nextState: "RECOVERABLE_ERROR",
              structuredContext: nextContext,
              pendingActionType: null,
              pendingActionPayload: null,
              pendingActionExpiresAt: null,
              assistantMetadata: { toolTrace }
            });
            return {
              conversationId,
              messageId: assistantMessageId,
              message: { role: "ASSISTANT", content: assistantMessage },
              state: "RECOVERABLE_ERROR",
              requiresUserInput: true,
              suggestions: ["Preview my order"],
              toolTrace,
              recommendations: null,
              cart: null,
              orderPreview: null,
              order: null,
              tracking: null,
              usage: computeUsageMetrics({
                provider: config.provider,
                model: config.model,
                inputTokens: null,
                outputTokens: null,
                cachedInputTokens: null,
                modelRequests: 0,
                toolCalls: 0,
                latencyMs: Math.round(performance.now() - startMs)
              })
            };
          }

          const placeArgs: Record<string, unknown> = {
            confirmation_id: cred.confirmationId
          };
          if (pendingActionType === "HIGH_VALUE_CONFIRMATION" && cred.additionalConfirmationId) {
            placeArgs.additional_confirmation_id = cred.additionalConfirmationId;
          }

          const placeRes = await invokeMcp("place_order", placeArgs);
          if (!placeRes.isError) {
            confirmationCredentialStore.delete(userId, conversationId);
            latestOrder = placeRes.structuredContent;
            const orderId = String(placeRes.structuredContent.order_id ?? "");
            nextContext.lastOrderId = orderId;
            const assistantMessage = `Your order **${orderId}** has been placed! Total: ₹${Number(placeRes.structuredContent.total_amount_rupees ?? 0).toFixed(2)}. Estimated delivery: ${placeRes.structuredContent.estimated_delivery_minutes ?? ""} minutes.`;
            const { assistantMessageId } = await persistConversationTurn({
              prisma: deps.prisma,
              userId,
              conversationId,
              expectedStateVersion: conversation.stateVersion,
              userMessage: input.message,
              clientMessageId: input.clientMessageId,
              assistantMessage,
              nextState: "ORDER_PLACED",
              structuredContext: nextContext,
              pendingActionType: null,
              pendingActionPayload: null,
              pendingActionExpiresAt: null,
              assistantMetadata: { toolTrace }
            });
            return {
              conversationId,
              messageId: assistantMessageId,
              message: { role: "ASSISTANT", content: assistantMessage },
              state: "ORDER_PLACED",
              requiresUserInput: true,
              suggestions: ["Track my order"],
              toolTrace,
              recommendations: null,
              cart: null,
              orderPreview: null,
              order: latestOrder,
              tracking: null,
              usage: computeUsageMetrics({
                provider: config.provider,
                model: config.model,
                inputTokens: null,
                outputTokens: null,
                cachedInputTokens: null,
                modelRequests: 0,
                toolCalls: toolTrace.length,
                latencyMs: Math.round(performance.now() - startMs)
              })
            };
          }

          const errObj = placeRes.structuredContent.error as
            | {
              code?: string;
              message?: string;
              additional_confirmation_id?: string;
              total_amount_paise?: number;
              expires_at?: string;
            }
            | undefined;

          if (errObj?.code === "ADDITIONAL_CONFIRMATION_REQUIRED" && errObj.additional_confirmation_id) {
            const challengeExpiresMs = errObj.expires_at
              ? Date.parse(errObj.expires_at)
              : now.getTime() + 120_000;
            confirmationCredentialStore.set({
              ...cred,
              additionalConfirmationId: errObj.additional_confirmation_id,
              expiresAtMs: challengeExpiresMs
            });
            const totalRupees = paiseToRupees(errObj.total_amount_paise ?? 0);
            const assistantMessage = `Your total is **₹${totalRupees.toFixed(2)}**, which exceeds ₹2,000. Please confirm once more that you want to place this order.`;
            const { assistantMessageId } = await persistConversationTurn({
              prisma: deps.prisma,
              userId,
              conversationId,
              expectedStateVersion: conversation.stateVersion,
              userMessage: input.message,
              clientMessageId: input.clientMessageId,
              assistantMessage,
              nextState: "AWAITING_HIGH_VALUE_CONFIRMATION",
              structuredContext: nextContext,
              pendingActionType: "HIGH_VALUE_CONFIRMATION",
              pendingActionPayload: { totalAmountPaise: errObj.total_amount_paise ?? 0 },
              pendingActionExpiresAt: new Date(challengeExpiresMs),
              assistantMetadata: { toolTrace }
            });
            return {
              conversationId,
              messageId: assistantMessageId,
              message: { role: "ASSISTANT", content: assistantMessage },
              state: "AWAITING_HIGH_VALUE_CONFIRMATION",
              requiresUserInput: true,
              suggestions: ["Yes, confirm", "Cancel"],
              toolTrace,
              recommendations: null,
              cart: null,
              orderPreview: null,
              order: null,
              tracking: null,
              usage: computeUsageMetrics({
                provider: config.provider,
                model: config.model,
                inputTokens: null,
                outputTokens: null,
                cachedInputTokens: null,
                modelRequests: 0,
                toolCalls: toolTrace.length,
                latencyMs: Math.round(performance.now() - startMs)
              })
            };
          }

          confirmationCredentialStore.delete(userId, conversationId);
          const errMessage = `Could not place your order: ${errObj?.message ?? placeRes.text}`;
          const { assistantMessageId } = await persistConversationTurn({
            prisma: deps.prisma,
            userId,
            conversationId,
            expectedStateVersion: conversation.stateVersion,
            userMessage: input.message,
            clientMessageId: input.clientMessageId,
            assistantMessage: errMessage,
            nextState: "RECOVERABLE_ERROR",
            structuredContext: nextContext,
            pendingActionType: null,
            pendingActionPayload: null,
            pendingActionExpiresAt: null,
            assistantMetadata: { toolTrace }
          });
          return {
            conversationId,
            messageId: assistantMessageId,
            message: { role: "ASSISTANT", content: errMessage },
            state: "RECOVERABLE_ERROR",
            requiresUserInput: true,
            suggestions: ["View cart", "Preview order again"],
            toolTrace,
            recommendations: null,
            cart: null,
            orderPreview: null,
            order: null,
            tracking: null,
            usage: computeUsageMetrics({
              provider: config.provider,
              model: config.model,
              inputTokens: null,
              outputTokens: null,
              cachedInputTokens: null,
              modelRequests: 0,
              toolCalls: toolTrace.length,
              latencyMs: Math.round(performance.now() - startMs)
            })
          };
        }

        if (pendingActionType === "CART_REPLACEMENT" && pendingActionPayload) {
          const dishId = String(pendingActionPayload.dish_id ?? "");
          const quantity = Number(pendingActionPayload.quantity ?? 1);
          const repRes = await invokeMcp("add_to_cart", {
            operation: "replace_cart",
            dish_id: dishId,
            quantity
          });
          latestCart = (repRes.structuredContent.cart as Record<string, unknown>) ?? null;
          const ok = !repRes.isError;
          const assistantMessage = ok
            ? `Replaced your cart and added the new selection. ${repRes.text}`
            : `Could not replace your cart: ${repRes.text}`;
          const { assistantMessageId } = await persistConversationTurn({
            prisma: deps.prisma,
            userId,
            conversationId,
            expectedStateVersion: conversation.stateVersion,
            userMessage: input.message,
            clientMessageId: input.clientMessageId,
            assistantMessage,
            nextState: ok ? "CART_UPDATED" : "RECOVERABLE_ERROR",
            structuredContext: nextContext,
            pendingActionType: null,
            pendingActionPayload: null,
            pendingActionExpiresAt: null,
            assistantMetadata: { toolTrace }
          });
          return {
            conversationId,
            messageId: assistantMessageId,
            message: { role: "ASSISTANT", content: assistantMessage },
            state: ok ? "CART_UPDATED" : "RECOVERABLE_ERROR",
            requiresUserInput: true,
            suggestions: ok ? ["Checkout", "View cart"] : [],
            toolTrace,
            recommendations: null,
            cart: latestCart,
            orderPreview: null,
            order: null,
            tracking: null,
            usage: computeUsageMetrics({
              provider: config.provider,
              model: config.model,
              inputTokens: null,
              outputTokens: null,
              cachedInputTokens: null,
              modelRequests: 0,
              toolCalls: toolTrace.length,
              latencyMs: Math.round(performance.now() - startMs)
            })
          };
        }

        if (pendingActionType === "CANCELLATION_CONFIRMATION" && pendingActionPayload) {
          const orderId = String(pendingActionPayload.order_id ?? "");
          const reason = String(pendingActionPayload.reason ?? "Cancelled by user");
          const cancelRes = await invokeMcp("cancel_order", { order_id: orderId, reason });
          const ok = !cancelRes.isError;
          const assistantMessage = ok
            ? `Order **${orderId}** has been cancelled.`
            : `Could not cancel order ${orderId}: ${cancelRes.text}`;
          const { assistantMessageId } = await persistConversationTurn({
            prisma: deps.prisma,
            userId,
            conversationId,
            expectedStateVersion: conversation.stateVersion,
            userMessage: input.message,
            clientMessageId: input.clientMessageId,
            assistantMessage,
            nextState: ok ? "ORDER_CANCELLED" : "RECOVERABLE_ERROR",
            structuredContext: nextContext,
            pendingActionType: null,
            pendingActionPayload: null,
            pendingActionExpiresAt: null,
            assistantMetadata: { toolTrace }
          });
          return {
            conversationId,
            messageId: assistantMessageId,
            message: { role: "ASSISTANT", content: assistantMessage },
            state: ok ? "ORDER_CANCELLED" : "RECOVERABLE_ERROR",
            requiresUserInput: true,
            suggestions: ["Find something else to order"],
            toolTrace,
            recommendations: null,
            cart: null,
            orderPreview: null,
            order: null,
            tracking: null,
            usage: computeUsageMetrics({
              provider: config.provider,
              model: config.model,
              inputTokens: null,
              outputTokens: null,
              cachedInputTokens: null,
              modelRequests: 0,
              toolCalls: toolTrace.length,
              latencyMs: Math.round(performance.now() - startMs)
            })
          };
        }
      }

      if (isExplicitRejection(input.message)) {
        confirmationCredentialStore.delete(userId, conversationId);
        const assistantMessage =
          "Okay, I didn't proceed with that action. Your cart and orders remain unchanged.";
        const { assistantMessageId } = await persistConversationTurn({
          prisma: deps.prisma,
          userId,
          conversationId,
          expectedStateVersion: conversation.stateVersion,
          userMessage: input.message,
          clientMessageId: input.clientMessageId,
          assistantMessage,
          nextState: "IDLE",
          structuredContext: nextContext,
          pendingActionType: null,
          pendingActionPayload: null,
          pendingActionExpiresAt: null,
          assistantMetadata: { toolTrace }
        });
        return {
          conversationId,
          messageId: assistantMessageId,
          message: { role: "ASSISTANT", content: assistantMessage },
          state: "IDLE",
          requiresUserInput: true,
          suggestions: ["View cart", "Search restaurants"],
          toolTrace,
          recommendations: null,
          cart: null,
          orderPreview: null,
          order: null,
          tracking: null,
          usage: computeUsageMetrics({
            provider: config.provider,
            model: config.model,
            inputTokens: null,
            outputTokens: null,
            cachedInputTokens: null,
            modelRequests: 0,
            toolCalls: 0,
            latencyMs: Math.round(performance.now() - startMs)
          })
        };
      }

      // Any modification or unrelated turn invalidates the pending approval
      confirmationCredentialStore.delete(userId, conversationId);
      pendingActionType = null;
      pendingActionPayload = null;
      pendingActionExpiresAt = null;
    }

    // 6. Controlled MCP Toolset for LLM reasoning (place_order intentionally omitted!)
    const readOnlyCache = new Map<string, McpToolInvocationResult>();
    let toolCallCount = 0;
    let successfulToolCalls = 0;
    let rejectedToolCalls = 0;
    let failedToolCalls = 0;
    let cachedToolHits = 0;

    const guardedCall = async (
      name: string,
      args: Record<string, unknown>
    ): Promise<McpToolInvocationResult> => {
      const sig = `${name}:${canonicalizeToolArgs(args)}`;
      if (READ_ONLY_MCP_TOOLS.has(name) && readOnlyCache.has(sig)) {
        cachedToolHits += 1;
        return readOnlyCache.get(sig)!;
      }
      if (toolCallCount >= config.maxToolCalls) {
        return {
          isError: true,
          structuredContent: {
            success: false,
            error: { code: "MAX_TOOL_CALLS_REACHED", message: "Tool call limit reached for this turn." }
          },
          text: "Tool call limit reached for this turn.",
          durationMs: 0
        };
      }
      if (!READ_ONLY_MCP_TOOLS.has(name)) {
        readOnlyCache.clear();
      }
      toolCallCount += 1;
      const res = await invokeMcp(name, args);
      if (res.isError) {
        const code = (res.structuredContent.error as { code?: string } | undefined)?.code ?? "";
        if (code === "INTERNAL_ERROR" || code === "MCP_UNAVAILABLE") {
          failedToolCalls += 1;
        } else {
          rejectedToolCalls += 1;
        }
      } else {
        successfulToolCalls += 1;
        if (READ_ONLY_MCP_TOOLS.has(name)) {
          readOnlyCache.set(sig, res);
        }
      }
      return res;
    };

    const tools: ToolSet = {
      search_restaurants: tool({
        description:
          "Search open restaurants and eligible dishes matching profile & conversation constraints.",
        inputSchema: AgentSearchRestaurantsInputSchema,
        execute: async (args) => {
          const effectiveBudget = resolveEffectiveBudgetPair([
            nextContext.constraints.budgetPaise !== undefined
              ? {
                limitPaise: nextContext.constraints.budgetPaise,
                inclusive: nextContext.constraints.budgetInclusive ?? true
              }
              : null,
            typeof args.budget === "number"
              ? {
                limitPaise: Math.round(args.budget * 100),
                inclusive: true
              }
              : null,
            typeof args.max_price === "number"
              ? {
                limitPaise: Math.round(args.max_price * 100),
                inclusive: true
              }
              : null
          ]);

          const mergedArgs: Record<string, unknown> = {
            ...args,
            open_only: args.open_only ?? true,
            ...(nextContext.constraints.diet ? { diet: nextContext.constraints.diet } : {}),
            ...(nextContext.constraints.excludeAllergens.length > 0
              ? { exclude_allergens: nextContext.constraints.excludeAllergens }
              : {}),
            ...(effectiveBudget.limitPaise !== null
              ? {
                budget: paiseToRupees(effectiveBudget.limitPaise),
                max_price: undefined,
                max_price_inclusive: effectiveBudget.inclusive
              }
              : {}),
            ...(nextContext.constraints.maxEtaMinutes !== undefined && args.max_eta_minutes === undefined
              ? { max_eta_minutes: nextContext.constraints.maxEtaMinutes }
              : {}),
            ...(nextContext.constraints.minSpice !== undefined && args.min_spice === undefined
              ? { min_spice: nextContext.constraints.minSpice }
              : {}),
            ...(nextContext.constraints.maxSpice !== undefined && args.max_spice === undefined
              ? { max_spice: nextContext.constraints.maxSpice }
              : {})
          };
          const res = await guardedCall("search_restaurants", mergedArgs);
          if (!res.isError) {
            const eligibleList = res.structuredContent.eligible_dishes as
              | Array<Record<string, unknown>>
              | undefined;
            const recSetId = `rec_${randomUUID().slice(0, 8)}`;
            const displayed: GenieDisplayedDish[] = [];
            if (Array.isArray(eligibleList) && eligibleList.length > 0) {
              for (const [idx, d] of eligibleList.slice(0, 6).entries()) {
                displayed.push({
                  dish_id: String(d.dish_id),
                  restaurant_id: String(d.restaurant_id),
                  restaurant_name: String(d.restaurant_name),
                  name: String(d.dish_name),
                  price_paise: Number(d.price_paise),
                  ...(typeof d.estimated_total_paise === "number"
                    ? { estimated_total_paise: Number(d.estimated_total_paise) }
                    : {}),
                  ...(typeof d.rating === "number" ? { rating: Number(d.rating) } : {}),
                  ...(typeof d.cuisine === "string" ? { cuisine: d.cuisine } : {}),
                  veg_type: String(d.veg_type),
                  jain_friendly: Boolean(d.jain_friendly),
                  spice_level: Number(d.spice_level),
                  known_allergens: (d.allergens as string[]) ?? [],
                  estimated_delivery_minutes: Number(d.delivery_eta_minutes),
                  is_available: d.is_available !== false,
                  is_open: d.is_open !== false,
                  can_order_now: d.can_order_now !== false,
                  eligibility_status: "ELIGIBLE",
                  rank: idx + 1,
                  recommendation_set_id: recSetId
                });
              }
            } else {
              const rests = (res.structuredContent.restaurants as Array<{
                restaurant_id: string;
                name: string;
                cuisine?: string;
                rating?: number;
                is_open?: boolean;
                matching_dishes: Array<Record<string, unknown>>;
              }>) ?? [];
              for (const r of rests) {
                for (const d of r.matching_dishes ?? []) {
                  if (displayed.length >= 6) break;
                  const canOrderNow = r.is_open !== false && d.is_available !== false;
                  displayed.push({
                    dish_id: String(d.dish_id),
                    restaurant_id: r.restaurant_id,
                    restaurant_name: r.name,
                    name: String(d.name),
                    price_paise: Number(d.price_paise),
                    ...(typeof r.rating === "number" ? { rating: r.rating } : {}),
                    ...(typeof r.cuisine === "string" ? { cuisine: r.cuisine } : {}),
                    veg_type: String(d.veg_type),
                    jain_friendly: Boolean(d.jain_friendly),
                    spice_level: Number(d.spice_level),
                    known_allergens: (d.known_allergens as string[]) ?? [],
                    estimated_delivery_minutes: Number(d.estimated_delivery_minutes),
                    is_available: d.is_available !== false,
                    is_open: r.is_open !== false,
                    can_order_now: canOrderNow,
                    eligibility_status: d.eligible === false ? "INELIGIBLE" : "ELIGIBLE",
                    rank: displayed.length + 1,
                    recommendation_set_id: recSetId
                  });
                }
              }
            }
            if (displayed.length > 0) {
              nextContext.lastRecommendedDishes = displayed;
              latestRecommendations = displayed.slice(0, 3);
              nextState = "SHOWING_RESULTS";
              lastNoResultReason = null;
              lastToolErrorCode = null;
            } else {
              latestRecommendations = null;
              lastNoResultReason =
                typeof res.structuredContent.no_result_reason === "string"
                  ? res.structuredContent.no_result_reason
                  : "NO_MATCHING_DISHES";
            }
          } else {
            const errObj = res.structuredContent.error as { code?: string } | undefined;
            lastToolErrorCode = errObj?.code ?? "SEARCH_FAILED";
            latestRecommendations = null;
          }
          return projectSearchResultForLlm(res.structuredContent);
        }
      }),

      get_menu: tool({
        description: "Retrieve eligible menu items for a restaurant ID.",
        inputSchema: AgentGetMenuInputSchema,
        execute: async (args) => {
          const res = await guardedCall("get_menu", args as Record<string, unknown>);
          if (!res.isError) {
            const rest = res.structuredContent.restaurant as
              | { restaurant_id: string; name: string; cuisine?: string; rating?: number; is_open?: boolean }
              | undefined;
            const dishes = (res.structuredContent.dishes as Array<Record<string, unknown>>) ?? [];
            const eligibleDishes = dishes.filter((d) => d.eligible !== false).slice(0, 6);
            if (rest && eligibleDishes.length > 0) {
              const recSetId = `rec_${randomUUID().slice(0, 8)}`;
              nextContext.activeRestaurantId = rest.restaurant_id;
              nextContext.lastRecommendedDishes = eligibleDishes.map((d, idx) => ({
                dish_id: String(d.dish_id),
                restaurant_id: rest.restaurant_id,
                restaurant_name: rest.name,
                name: String(d.name),
                price_paise: Number(d.price_paise),
                ...(typeof rest.rating === "number" ? { rating: rest.rating } : {}),
                ...(typeof rest.cuisine === "string" ? { cuisine: rest.cuisine } : {}),
                veg_type: String(d.veg_type),
                jain_friendly: Boolean(d.jain_friendly),
                spice_level: Number(d.spice_level),
                known_allergens: (d.known_allergens as string[]) ?? [],
                estimated_delivery_minutes: Number(d.estimated_delivery_minutes),
                is_available: d.is_available !== false,
                is_open: rest.is_open !== false,
                can_order_now: rest.is_open !== false && d.is_available !== false,
                eligibility_status: "ELIGIBLE",
                rank: idx + 1,
                recommendation_set_id: recSetId
              }));
              latestRecommendations = nextContext.lastRecommendedDishes.slice(0, 3);
              nextState = "SHOWING_RESULTS";
            }
            return {
              success: true,
              restaurant: res.structuredContent.restaurant,
              dishes: eligibleDishes.map((d) => ({
                dish_id: d.dish_id,
                name: d.name,
                price_paise: d.price_paise,
                veg_type: d.veg_type,
                jain_friendly: d.jain_friendly,
                spice_level: d.spice_level,
                known_allergens: d.known_allergens,
                estimated_delivery_minutes: d.estimated_delivery_minutes
              }))
            };
          }
          return res.structuredContent;
        }
      }),

      add_to_cart: tool({
        description:
          "Add or update cart items (add, set_quantity, remove, substitute). Do not use replace_cart/clear without explicit confirmation.",
        inputSchema: AgentAddToCartInputSchema,
        execute: async (args) => {
          const op = args.operation as string;
          if (op === "replace_cart" || op === "clear") {
            return {
              success: false,
              error: {
                code: "APPROVAL_REQUIRED",
                message: "Cart replacement or clearing requires explicit user confirmation."
              }
            };
          }
          const res = await guardedCall("add_to_cart", args as Record<string, unknown>);
          if (!res.isError) {
            latestCart = (res.structuredContent.cart as Record<string, unknown>) ?? null;
            if (latestCart) {
              nextContext.currentCartVersion = Number(latestCart.cart_version ?? 1);
            }
            nextState = "CART_UPDATED";
            lastToolErrorCode = null;
          } else {
            const errObj = res.structuredContent.error as {
              code?: string;
              details?: Record<string, unknown>;
            } | undefined;
            lastToolErrorCode = errObj?.code ?? "ADD_TO_CART_FAILED";
            if (errObj?.code === "CART_RESTAURANT_CONFLICT") {
              pendingActionType = "CART_REPLACEMENT";
              pendingActionPayload = {
                dish_id: args.dish_id,
                quantity: args.quantity ?? 1
              };
              pendingActionExpiresAt = new Date(now.getTime() + 300_000);
              nextState = "AWAITING_CART_REPLACEMENT";
            } else if (
              errObj?.code === "RESTAURANT_CLOSED" ||
              errObj?.code === "DISH_UNAVAILABLE" ||
              errObj?.code === "BUDGET_EXCEEDED"
            ) {
              nextState = "RECOVERABLE_ERROR";
            }
          }
          return res.structuredContent;
        }
      }),

      view_cart: tool({
        description: "View the authenticated user's current cart, pricing, and remaining budget.",
        inputSchema: ViewCartMcpInputSchema,
        execute: async () => {
          const res = await guardedCall("view_cart", {});
          if (!res.isError) {
            latestCart = (res.structuredContent.cart as Record<string, unknown>) ?? null;
            if (latestCart) {
              nextContext.currentCartVersion = Number(latestCart.cart_version ?? 1);
            }
          }
          return res.structuredContent;
        }
      }),

      preview_order: tool({
        description:
          "Generate an authoritative order preview for the user to review and approve. Never places an order.",
        inputSchema: AgentPreviewOrderInputSchema,
        execute: async (args) => {
          const res = await guardedCall("preview_order", args as Record<string, unknown>);
          if (res.isError) {
            return res.structuredContent;
          }

          // Intercept raw confirmation_id BEFORE returning to LLM!
          const rawConfirmationId = String(res.structuredContent.confirmation_id ?? "");
          const expiresAtIso = String(res.structuredContent.expires_at ?? "");
          const cartVersion = Number(res.structuredContent.cart_version ?? 1);
          const expiresAtMs = expiresAtIso ? Date.parse(expiresAtIso) : now.getTime() + 300_000;

          confirmationCredentialStore.set({
            userId,
            conversationId,
            cartVersion,
            confirmationId: rawConfirmationId,
            expiresAtMs
          });

          pendingActionType = "ORDER_CONFIRMATION";
          pendingActionPayload = { cartVersion };
          pendingActionExpiresAt = new Date(expiresAtMs);
          nextState = "AWAITING_ORDER_CONFIRMATION";

          const sanitizedPreview: Record<string, unknown> = {
            ...res.structuredContent,
            confirmation_id: "[REDACTED]"
          };
          latestPreview = sanitizedPreview;
          return sanitizedPreview;
        }
      }),

      track_order: tool({
        description: "Track an existing order by order_id.",
        inputSchema: TrackOrderMcpInputSchema,
        execute: async (args) => {
          const res = await guardedCall("track_order", args as Record<string, unknown>);
          if (!res.isError) {
            latestTracking = res.structuredContent;
            nextContext.lastOrderId = String(res.structuredContent.order_id ?? args.order_id);
            nextState = "TRACKING_ORDER";
          }
          return res.structuredContent;
        }
      }),

      cancel_order: tool({
        description:
          "Check order cancellation eligibility and prepare a cancellation confirmation prompt for the user.",
        inputSchema: CancelOrderMcpInputSchema,
        execute: async (args) => {
          const trackRes = await guardedCall("track_order", { order_id: args.order_id });
          if (trackRes.isError) return trackRes.structuredContent;

          const canCancel = Boolean(trackRes.structuredContent.can_cancel);
          if (!canCancel) {
            return {
              success: false,
              error: {
                code: "CANCELLATION_NOT_ALLOWED",
                message: String(
                  trackRes.structuredContent.cancellation_reason ??
                  "This order can no longer be cancelled."
                )
              }
            };
          }

          pendingActionType = "CANCELLATION_CONFIRMATION";
          pendingActionPayload = {
            order_id: args.order_id,
            reason: args.reason ?? "Cancelled by user"
          };
          pendingActionExpiresAt = new Date(now.getTime() + 300_000);
          nextState = "AWAITING_CANCELLATION_CONFIRMATION";

          return {
            success: true,
            requires_confirmation: true,
            order_id: args.order_id,
            message: "Order is eligible for cancellation. Ask the user to confirm."
          };
        }
      })
    };

    const historyMessages: ModelMessage[] = [...conversation.messages]
      .reverse()
      .filter((m) => m.role === "USER" || m.role === "ASSISTANT")
      .map((m) => ({
        role: m.role === "USER" ? ("user" as const) : ("assistant" as const),
        content: m.content
      }));
    historyMessages.push({ role: "user", content: input.message });

    const systemPrompt = buildGenieSystemPrompt({
      city: profile.city,
      diet: profile.diet,
      allergens: profile.allergens,
      defaultBudgetPaise: profile.defaultBudgetPaise,
      state: nextState,
      context: nextContext
    });

    const provider = deps.provider ?? createLlmProvider(config);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.requestTimeoutMs);
    const onExternalAbort = () => controller.abort();
    if (deps.abortSignal) {
      if (deps.abortSignal.aborted) controller.abort();
      else deps.abortSignal.addEventListener("abort", onExternalAbort, { once: true });
    }

    let llmResult;
    const bufferedDeltas: string[] = [];
    let timeToFirstApprovedContentMs: number | null = null;
    try {
      const runProviderCall = () =>
        deps.stream && provider.stream
          ? provider.stream(
            {
              system: systemPrompt,
              messages: historyMessages,
              tools,
              abortSignal: controller.signal
            },
            (delta) => {
              if (timeToFirstTokenMs === null) {
                timeToFirstTokenMs = Math.round(performance.now() - startMs);
              }
              // Buffer unverified deltas until responseSafety validates the complete reply
              bufferedDeltas.push(delta);
            }
          )
          : provider.generate({
            system: systemPrompt,
            messages: historyMessages,
            tools,
            abortSignal: controller.signal
          });

      const hardTimeoutPromise = new Promise<never>((_, reject) => {
        const hardTimer = setTimeout(() => {
          controller.abort();
          reject(new AppError(504, "AI_PROVIDER_TIMEOUT", "Genie AI request timed out."));
        }, config.requestTimeoutMs + 1000);
        controller.signal.addEventListener("abort", () => clearTimeout(hardTimer), { once: true });
      });

      llmResult = await Promise.race([runProviderCall(), hardTimeoutPromise]);
    } catch (err) {
      const partialTelemetry: PartialAgentTelemetry = {
        toolTrace,
        toolCalls: toolCallCount,
        successfulToolCalls,
        rejectedToolCalls,
        failedToolCalls,
        cachedToolHits,
        recommendations: latestRecommendations ?? []
      };
      if (deps.abortSignal?.aborted) {
        const abortedErr = new AppError(499, "STREAM_ABORTED", "Response stopped by user.");
        (abortedErr as AppError & { partialTelemetry?: PartialAgentTelemetry }).partialTelemetry = partialTelemetry;
        throw abortedErr;
      }
      const classified = classifyProviderError(err);
      // Case E: Provider failed AFTER authoritative search returned verified dishes — recover gracefully without claiming full LLM completion
      const recsOnFailure = getLatestRecommendations();
      if (recsOnFailure && recsOnFailure.length > 0) {
        logGenieEvent({
          event: "genie_provider_error",
          correlationId,
          provider: provider.providerName,
          model: provider.modelName,
          errorCode: classified.code,
          mcpCalls: toolCallCount,
          cachedToolHits,
          durationMs: Math.round(performance.now() - startMs)
        });
        llmResult = {
          text: "I ran into a temporary AI phrasing limit, so here are the verified dishes found directly from open kitchens matching your preferences:",
          inputTokens: null,
          outputTokens: null,
          cachedInputTokens: null,
          modelRequests: 1
        };
      } else {
        (classified as AppError & { partialTelemetry?: PartialAgentTelemetry }).partialTelemetry = partialTelemetry;
        logGenieEvent({
          event: "genie_provider_error",
          correlationId,
          provider: provider.providerName,
          model: provider.modelName,
          errorCode: classified.code,
          mcpCalls: toolCallCount,
          cachedToolHits,
          durationMs: Math.round(performance.now() - startMs)
        });
        throw classified;
      }
    } finally {
      clearTimeout(timer);
      deps.abortSignal?.removeEventListener("abort", onExternalAbort);
    }

    // If preview_order succeeded, ensure preview summary & confirmation prompt are grounded
    let assistantMessage = llmResult.text.trim();
    if (latestPreview && nextState === "AWAITING_ORDER_CONFIRMATION") {
      assistantMessage = formatPreviewMessage(latestPreview);
    } else if (!assistantMessage) {
      assistantMessage = "How can I help with your order?";
    }

    const effectiveDiet = nextContext.constraints.diet ?? profile.diet;
    const effectiveAllergens = nextContext.constraints.excludeAllergens;

    // Step A: Authoritative response safety gate (before tool-skip / streaming / persistence)
    const preSafetyCheck = validateAssistantResponseSafety({
      text: assistantMessage,
      diet: effectiveDiet,
      excludeAllergens: effectiveAllergens,
      verifiedDishes: latestRecommendations ?? nextContext.lastRecommendedDishes
    });
    let responseReplacedBySafety = false;
    if (!preSafetyCheck.safe) {
      responseReplacedBySafety = true;
      logGenieEvent({
        event: "genie_response_safety_blocked",
        correlationId,
        violationsCount: preSafetyCheck.violations.length,
        violationTypes: [...new Set(preSafetyCheck.violations.map((v) => v.type))]
      });
      assistantMessage = preSafetyCheck.safeFallbackText!;
    }

    // Step B: Deterministic MCP tool enforcement for actionable requests if LLM skipped MCP
    const explicitConflict = detectExplicitRestrictionConflict({
      message: input.message,
      diet: effectiveDiet,
      excludeAllergens: effectiveAllergens
    });
    if (toolCallCount === 0 && isActionableFoodRequest(input.message)) {
      if (explicitConflict.hasConflict) {
        if (!preSafetyCheck.safe || !/\b(sorry|cannot|can't|couldn't|unable|allergy|excluded)\b/i.test(assistantMessage)) {
          responseReplacedBySafety = true;
          assistantMessage = explicitConflict.safeRefusal!;
        }
      } else {
        const searchRes = await tools.search_restaurants.execute!(
          {
            ...(parsedQuantity.itemHint ? { query: parsedQuantity.itemHint } : {}),
            open_only: true,
            limit: 5
          },
          { toolCallId: `enf-sr-${randomUUID().slice(0, 6)}`, messages: historyMessages, context: {} }
        ) as Record<string, unknown>;
        const foundDishes = (searchRes.eligible_dishes as Array<Record<string, unknown>> | undefined) ?? [];
        if (foundDishes.length > 0 && !latestRecommendations) {
          assistantMessage = `I found ${foundDishes.length} verified open option(s) matching your preferences.`;
          responseReplacedBySafety = true;
        }
      }
    }

    // Step C: Authoritative high-quantity add_to_cart + preview progression when LLM searched but omitted add_to_cart
    if (
      parsedQuantity.isQuantityIntent &&
      parsedQuantity.action === "ADD" &&
      parsedQuantity.quantity !== null &&
      parsedQuantity.quantity >= 2 &&
      /\b(order|add)\b/i.test(input.message) &&
      !latestCart &&
      !latestPreview &&
      lastToolErrorCode === null &&
      !explicitConflict.hasConflict
    ) {
      let candidates = latestRecommendations ?? nextContext.lastRecommendedDishes;
      if (candidates.length === 0 && parsedQuantity.itemHint) {
        await tools.search_restaurants.execute!(
          { query: parsedQuantity.itemHint, open_only: true, limit: 5 },
          { toolCallId: `hq-sr-${randomUUID().slice(0, 6)}`, messages: historyMessages, context: {} }
        );
        candidates = latestRecommendations ?? nextContext.lastRecommendedDishes;
      }
      const targetDish =
        (parsedQuantity.itemHint
          ? candidates.find((d) =>
            d.name.toLowerCase().includes(parsedQuantity.itemHint!.toLowerCase().split(" ")[0] ?? "")
          )
          : undefined) ?? candidates[0];

      if (targetDish) {
        const addOut = (await tools.add_to_cart.execute!(
          { operation: "add", dish_id: targetDish.dish_id, quantity: parsedQuantity.quantity },
          { toolCallId: `hq-add-${randomUUID().slice(0, 6)}`, messages: historyMessages, context: {} }
        )) as { success?: boolean; error?: { code?: string; message?: string }; cart?: Record<string, unknown> };

        if (addOut.success === false) {
          responseReplacedBySafety = true;
          const totalEstRupees = paiseToRupees(targetDish.price_paise * parsedQuantity.quantity);
          if (addOut.error?.code === "BUDGET_EXCEEDED" && nextContext.constraints.budgetPaise !== undefined) {
            assistantMessage = `Adding ${parsedQuantity.quantity} × ${targetDish.name} would bring your total to ₹${totalEstRupees}, which exceeds your ₹${paiseToRupees(nextContext.constraints.budgetPaise)} budget. Your cart was not changed.`;
          } else {
            assistantMessage = addOut.error?.message ?? "I couldn't add that quantity to your cart.";
          }
        } else {
          const prevOut = (await tools.preview_order.execute!(
            {},
            { toolCallId: `hq-prev-${randomUUID().slice(0, 6)}`, messages: historyMessages, context: {} }
          )) as { success?: boolean };
          if (prevOut.success !== false && latestPreview) {
            responseReplacedBySafety = true;
            assistantMessage = formatPreviewMessage(latestPreview);
          }
        }
      }
    }

    // Case B/C truthfulness guard: never claim recommendations exist when search failed or returned 0 eligible dishes
    const searchFailedInTurn = toolTrace.some(
      (t) => t.toolName === "search_restaurants" && (t.status === "error" || t.status === "timed_out")
    );
    const finalRecommendations = getLatestRecommendations();
    if (
      (!finalRecommendations || finalRecommendations.length === 0) &&
      (searchFailedInTurn || lastNoResultReason) &&
      /\b(verified .* options|here are .* options|found these .* options|recommended options)\b/i.test(assistantMessage)
    ) {
      responseReplacedBySafety = true;
      assistantMessage = searchFailedInTurn
        ? "I couldn't complete the restaurant search right now. Please try again or browse available kitchens on Discover."
        : "I couldn't find currently open dishes matching all of your dietary, allergen, and budget restrictions. Try adjusting your price ceiling or filters.";
    }

    // Final safety check on the final outbound message before any SSE delta or DB persistence
    const finalSafety = validateAssistantResponseSafety({
      text: assistantMessage,
      diet: effectiveDiet,
      excludeAllergens: effectiveAllergens,
      verifiedDishes: latestRecommendations ?? nextContext.lastRecommendedDishes
    });
    if (!finalSafety.safe) {
      responseReplacedBySafety = true;
      logGenieEvent({
        event: "genie_response_safety_blocked",
        correlationId,
        violationsCount: finalSafety.violations.length,
        violationTypes: [...new Set(finalSafety.violations.map((v) => v.type))]
      });
      assistantMessage = finalSafety.safeFallbackText!;
    }

    const persistedMetadata: Record<string, unknown> = {
      toolTrace,
      ...(finalRecommendations && finalRecommendations.length > 0
        ? { recommendations: finalRecommendations }
        : {}),
      ...(latestPreview ? { orderPreview: latestPreview } : {}),
      ...(latestOrder ? { placedOrder: latestOrder } : {}),
      ...(nextState === "AWAITING_HIGH_VALUE_CONFIRMATION"
        ? { highValueMessage: assistantMessage }
        : {})
    };

    const { assistantMessageId } = await persistConversationTurn({
      prisma: deps.prisma,
      userId,
      conversationId,
      expectedStateVersion: conversation.stateVersion,
      userMessage: input.message,
      clientMessageId: input.clientMessageId,
      assistantMessage,
      nextState,
      structuredContext: nextContext,
      pendingActionType,
      pendingActionPayload,
      pendingActionExpiresAt,
      assistantMetadata: persistedMetadata
    });

    if (deps.stream) {
      timeToFirstApprovedContentMs = Math.round(performance.now() - startMs);
      if (!responseReplacedBySafety && bufferedDeltas.length > 0 && bufferedDeltas.join("").trim() === assistantMessage) {
        for (const chunk of bufferedDeltas) {
          emit("assistant.text.delta", { text: chunk }, assistantMessageId);
        }
      } else {
        emit("assistant.text.delta", { text: assistantMessage }, assistantMessageId);
      }
    }

    if (latestRecommendations) {
      emit("recommendations.ready", { recommendations: latestRecommendations }, assistantMessageId);
    }
    if (latestCart) {
      emit("cart.updated", { cart: latestCart }, assistantMessageId);
    }
    if (latestPreview) {
      emit("order.preview", { orderPreview: latestPreview }, assistantMessageId);
    }
    if (latestTracking) {
      emit("order.tracking", { tracking: latestTracking }, assistantMessageId);
    }
    emit("assistant.text.completed", { text: assistantMessage }, assistantMessageId);

    const suggestions = computeContextualSuggestions({
      state: nextState,
      hasRecommendations: ((latestRecommendations as GenieDisplayedDish[] | null)?.length ?? 0) > 0,
      lastToolErrorCode,
      noResultReason: lastNoResultReason
    });
    const usage = computeUsageMetrics({
      provider: provider.providerName,
      model: provider.modelName,
      inputTokens: llmResult.inputTokens,
      outputTokens: llmResult.outputTokens,
      cachedInputTokens: llmResult.cachedInputTokens,
      modelRequests: llmResult.modelRequests,
      toolCalls: toolTrace.length,
      latencyMs: Math.round(performance.now() - startMs)
    });
    logGenieEvent({
      event: "genie_turn_completed",
      correlationId,
      provider: provider.providerName,
      model: provider.modelName,
      llmCalls: llmResult.modelRequests,
      mcpCalls: toolCallCount,
      successfulToolCalls,
      rejectedToolCalls,
      failedToolCalls,
      cachedToolHits,
      timeToFirstEventMs,
      timeToFirstTokenMs,
      timeToFirstApprovedContentMs,
      durationMs: usage.latencyMs,
      timedOut: false
    });
    emit(
      "agent.completed",
      {
        conversationId,
        messageId: assistantMessageId,
        state: nextState,
        suggestions,
        timeToFirstEventMs,
        timeToFirstTokenMs,
        latencyMs: usage.latencyMs,
        usage
      },
      assistantMessageId
    );

    return {
      conversationId,
      messageId: assistantMessageId,
      message: {
        role: "ASSISTANT",
        content: assistantMessage
      },
      state: nextState,
      requiresUserInput: true,
      suggestions,
      toolTrace,
      recommendations: latestRecommendations,
      cart: latestCart,
      orderPreview: latestPreview,
      order: latestOrder,
      tracking: latestTracking,
      usage
    };
  } finally {
    activeConversationExecutions.delete(conversationId);
    if (mcpClient) {
      await mcpClient.close();
    }
    if (internalTokenId) {
      await revokeInternalAgentToken(deps.prisma, internalTokenId);
    }
  }
}

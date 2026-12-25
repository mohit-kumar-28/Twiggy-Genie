import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import {
  AddToCartMcpInputSchema,
  CancelOrderMcpInputSchema,
  GetMenuMcpInputSchema,
  PreviewOrderMcpInputSchema,
  SearchRestaurantsMcpInputSchema,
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
import { tool, type ModelMessage, type ToolSet } from "ai";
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
import { computeUsageMetrics } from "../metrics/agentMetrics.js";
import { isExplicitApproval, isExplicitRejection } from "../policies/confirmationPolicy.js";
import { confirmationCredentialStore } from "../policies/confirmationStore.js";
import { mergeConstraints, parseNaturalConstraints } from "../policies/constraintPolicy.js";
import { buildGenieSystemPrompt } from "../prompts/systemPrompt.js";
import {
  classifyProviderError,
  createLlmProvider,
  type LlmProvider
} from "../providers/providerFactory.js";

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

    const toolTrace: GenieToolTraceItem[] = [];
    let latestCart: Record<string, unknown> | null = null;
    let latestPreview: Record<string, unknown> | null = null;
    let latestOrder: Record<string, unknown> | null = null;
    let latestTracking: Record<string, unknown> | null = null;
    let latestRecommendations: GenieDisplayedDish[] | null = null;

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
      toolTrace.push({
        toolName: name,
        status: res.isError ? "error" : "success",
        label,
        durationMs: res.durationMs,
        summary
      });
      emit(res.isError ? "tool.failed" : "tool.completed", {
        toolName: name,
        label,
        durationMs: res.durationMs,
        summary
      });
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
    const seenToolCalls = new Set<string>();
    let toolCallCount = 0;

    const guardedCall = async (
      name: string,
      args: Record<string, unknown>
    ): Promise<McpToolInvocationResult> => {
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
      const sig = `${name}:${JSON.stringify(args)}`;
      if (seenToolCalls.has(sig)) {
        return {
          isError: true,
          structuredContent: {
            success: false,
            error: { code: "DUPLICATE_TOOL_CALL", message: "Duplicate tool call skipped." }
          },
          text: "Duplicate tool call skipped.",
          durationMs: 0
        };
      }
      seenToolCalls.add(sig);
      toolCallCount += 1;
      return invokeMcp(name, args);
    };

    const tools: ToolSet = {
      search_restaurants: tool({
        description:
          "Search eligible restaurants and matching dishes satisfying profile and conversation constraints.",
        inputSchema: SearchRestaurantsMcpInputSchema,
        execute: async (args) => {
          const mergedArgs: Record<string, unknown> = {
            ...args,
            ...(nextContext.constraints.diet ? { diet: nextContext.constraints.diet } : {}),
            ...(nextContext.constraints.excludeAllergens.length > 0
              ? { exclude_allergens: nextContext.constraints.excludeAllergens }
              : {}),
            ...(nextContext.constraints.budgetPaise !== undefined && args.budget === undefined
              ? {
                  budget: paiseToRupees(nextContext.constraints.budgetPaise),
                  max_price_inclusive: nextContext.constraints.budgetInclusive ?? true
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
            const rests = (res.structuredContent.restaurants as Array<{
              restaurant_id: string;
              name: string;
              matching_dishes: Array<Record<string, unknown>>;
            }>) ?? [];
            const displayed: GenieDisplayedDish[] = [];
            for (const r of rests) {
              for (const d of r.matching_dishes ?? []) {
                if (displayed.length >= 6) break;
                displayed.push({
                  dish_id: String(d.dish_id),
                  restaurant_id: r.restaurant_id,
                  restaurant_name: r.name,
                  name: String(d.name),
                  price_paise: Number(d.price_paise),
                  veg_type: String(d.veg_type),
                  jain_friendly: Boolean(d.jain_friendly),
                  spice_level: Number(d.spice_level),
                  known_allergens: (d.known_allergens as string[]) ?? [],
                  estimated_delivery_minutes: Number(d.estimated_delivery_minutes)
                });
              }
            }
            if (displayed.length > 0) {
              nextContext.lastRecommendedDishes = displayed;
              latestRecommendations = displayed.slice(0, 3);
              nextState = "SHOWING_RESULTS";
            }
          }
          return res.structuredContent;
        }
      }),

      get_menu: tool({
        description: "Retrieve eligible menu items for a restaurant ID.",
        inputSchema: GetMenuMcpInputSchema,
        execute: async (args) => {
          const res = await guardedCall("get_menu", args as Record<string, unknown>);
          if (!res.isError) {
            const rest = res.structuredContent.restaurant as { restaurant_id: string; name: string } | undefined;
            const dishes = (res.structuredContent.dishes as Array<Record<string, unknown>>) ?? [];
            const eligibleDishes = dishes.filter((d) => d.eligible !== false).slice(0, 6);
            if (rest && eligibleDishes.length > 0) {
              nextContext.activeRestaurantId = rest.restaurant_id;
              nextContext.lastRecommendedDishes = eligibleDishes.map((d) => ({
                dish_id: String(d.dish_id),
                restaurant_id: rest.restaurant_id,
                restaurant_name: rest.name,
                name: String(d.name),
                price_paise: Number(d.price_paise),
                veg_type: String(d.veg_type),
                jain_friendly: Boolean(d.jain_friendly),
                spice_level: Number(d.spice_level),
                known_allergens: (d.known_allergens as string[]) ?? [],
                estimated_delivery_minutes: Number(d.estimated_delivery_minutes)
              }));
              latestRecommendations = nextContext.lastRecommendedDishes.slice(0, 3);
              nextState = "SHOWING_RESULTS";
            }
          }
          return res.structuredContent;
        }
      }),

      add_to_cart: tool({
        description:
          "Add a dish or update cart items (add, set_quantity, remove, substitute). Never use replace_cart or clear without explicit user confirmation.",
        inputSchema: AddToCartMcpInputSchema,
        execute: async (args) => {
          if (args.operation === "replace_cart" || args.operation === "clear") {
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
          } else {
            const errObj = res.structuredContent.error as {
              code?: string;
              details?: Record<string, unknown>;
            } | undefined;
            if (errObj?.code === "CART_RESTAURANT_CONFLICT") {
              pendingActionType = "CART_REPLACEMENT";
              pendingActionPayload = {
                dish_id: args.dish_id,
                quantity: args.quantity ?? 1
              };
              pendingActionExpiresAt = new Date(now.getTime() + 300_000);
              nextState = "AWAITING_CART_REPLACEMENT";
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
        inputSchema: PreviewOrderMcpInputSchema,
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
    try {
      if (deps.stream && provider.stream) {
        llmResult = await provider.stream(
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
            emit("assistant.text.delta", { text: delta });
          }
        );
      } else {
        llmResult = await provider.generate({
          system: systemPrompt,
          messages: historyMessages,
          tools,
          abortSignal: controller.signal
        });
      }
    } catch (err) {
      if (deps.abortSignal?.aborted) {
        throw new AppError(499, "STREAM_ABORTED", "Response stopped by user.");
      }
      throw classifyProviderError(err);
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
      assistantMetadata: { toolTrace }
    });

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

    const suggestions =
      nextState === "AWAITING_ORDER_CONFIRMATION"
        ? ["Yes, place it", "Cancel"]
        : nextState === "SHOWING_RESULTS"
          ? ["Add the first one", "Show cheaper options"]
          : [];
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

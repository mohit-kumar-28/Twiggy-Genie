import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AgentConversationState,
  GenieConversationDetail,
  GenieConversationSummary,
  GenieDisplayedDish,
  GenieStreamEvent,
  GenieToolStatus,
  GenieToolTraceItem
} from "@twiggy-genie/shared";
import { useCart } from "../context/CartContext";
import { ApiClientError } from "../lib/api";
import { genieApi } from "../services/genieApi";
import { streamGenieChat } from "../services/genieStream";

export interface LiveToolItem {
  toolName: string;
  label: string;
  status: GenieToolStatus;
  durationMs?: number;
  summary?: string;
  errorCode?: string;
}

function normalizeToolStatus(raw: unknown, eventType?: string): GenieToolStatus {
  if (raw === "running") return "running";
  if (raw === "success" || raw === "completed") return "success";
  if (raw === "rejected") return "rejected";
  if (raw === "cancelled") return "cancelled";
  if (raw === "timed_out") return "timed_out";
  if (raw === "error") return "error";
  return eventType === "tool.failed" ? "error" : "success";
}

function hydrateRecommendations(raw: unknown): GenieDisplayedDish[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid = raw.filter(
    (item): item is GenieDisplayedDish =>
      Boolean(item) &&
      typeof item === "object" &&
      typeof (item as GenieDisplayedDish).dish_id === "string" &&
      typeof (item as GenieDisplayedDish).name === "string" &&
      typeof (item as GenieDisplayedDish).restaurant_id === "string" &&
      typeof (item as GenieDisplayedDish).restaurant_name === "string" &&
      typeof (item as GenieDisplayedDish).price_paise === "number" &&
      Number.isFinite((item as GenieDisplayedDish).price_paise)
  );
  return valid.length > 0 ? valid : undefined;
}

export interface ChatDisplayMessage {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  createdAt: string;
  toolTrace?: GenieToolTraceItem[];
  recommendations?: GenieDisplayedDish[];
  orderPreview?: Record<string, unknown>;
  highValueMessage?: string;
  placedOrder?: Record<string, unknown>;
  trackingOrderId?: string;
  cancelledMessage?: string;
}

export function useGenieChat(initialConversationId?: string) {
  const { refreshCart } = useCart();
  const [conversations, setConversations] = useState<GenieConversationSummary[]>([]);
  const [activeConversation, setActiveConversation] = useState<GenieConversationDetail | null>(null);
  const [messages, setMessages] = useState<ChatDisplayMessage[]>([]);
  const [convState, setConvState] = useState<AgentConversationState>("IDLE");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [loadingConv, setLoadingConv] = useState(false);

  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [liveTools, setLiveTools] = useState<LiveToolItem[]>([]);
  const [agentError, setAgentError] = useState<{
    code: string;
    message: string;
    retryAfterSeconds?: number;
  } | null>(null);
  const [lastFailedInput, setLastFailedInput] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const activeConvIdRef = useRef<string | undefined>(initialConversationId);

  const loadConversations = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await genieApi.listConversations();
      setConversations(res.conversations);
    } catch {
      // ignore initial history load error
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  const openConversation = useCallback(async (conversationId: string) => {
    activeConvIdRef.current = conversationId;
    setLoadingConv(true);
    setAgentError(null);
    try {
      const res = await genieApi.getConversation(conversationId);
      if (activeConvIdRef.current !== conversationId) return;
      const conv = res.conversation;
      setActiveConversation(conv);
      setConvState(conv.state);
      const mapped: ChatDisplayMessage[] = conv.messages
        .filter((m) => m.role === "USER" || m.role === "ASSISTANT")
        .map((m) => {
          const meta = (m.metadata ?? {}) as Record<string, unknown>;
          const hydratedTrace = Array.isArray(meta.toolTrace)
            ? (meta.toolTrace as GenieToolTraceItem[]).map((t) => ({
                ...t,
                status: normalizeToolStatus(t.status)
              }))
            : undefined;
          return {
            id: m.id,
            role: m.role as "USER" | "ASSISTANT",
            content: m.content,
            createdAt: m.createdAt,
            toolTrace: hydratedTrace,
            recommendations: hydrateRecommendations(meta.recommendations),
            orderPreview:
              meta.orderPreview && typeof meta.orderPreview === "object"
                ? (meta.orderPreview as Record<string, unknown>)
                : undefined,
            placedOrder:
              meta.placedOrder && typeof meta.placedOrder === "object"
                ? (meta.placedOrder as Record<string, unknown>)
                : undefined,
            highValueMessage:
              typeof meta.highValueMessage === "string" ? meta.highValueMessage : undefined
          };
        });
      if (conv.structuredContext?.lastOrderId && mapped.length > 0) {
        const lastAssistant = [...mapped].reverse().find((m) => m.role === "ASSISTANT");
        if (lastAssistant) {
          lastAssistant.trackingOrderId = conv.structuredContext.lastOrderId;
        }
      }
      setMessages(mapped);
    } catch (err) {
      setAgentError({
        code: err instanceof ApiClientError ? err.code : "LOAD_FAILED",
        message: err instanceof ApiClientError ? err.message : "Could not load conversation."
      });
    } finally {
      setLoadingConv(false);
    }
  }, []);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (initialConversationId) {
      void openConversation(initialConversationId);
    } else {
      activeConvIdRef.current = undefined;
      setActiveConversation(null);
      setMessages([]);
      setConvState("IDLE");
      setSuggestions([]);
      setAgentError(null);
    }
  }, [initialConversationId, openConversation]);

  // Cross-tab cart sync listener
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const bc = new BroadcastChannel("twiggy_cart_sync");
    bc.onmessage = () => {
      void refreshCart();
    };
    return () => bc.close();
  }, [refreshCart]);

  const stopStreaming = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  }, []);

  const archiveConversation = useCallback(
    async (conversationId: string) => {
      await genieApi.deleteConversation(conversationId);
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      if (activeConvIdRef.current === conversationId) {
        activeConvIdRef.current = undefined;
        setActiveConversation(null);
        setMessages([]);
        setConvState("IDLE");
      }
    },
    []
  );

  const sendMessage = useCallback(
    async (text: string): Promise<string | undefined> => {
      const trimmed = text.trim();
      if (!trimmed || streaming) return undefined;

      setAgentError(null);
      setLastFailedInput(null);
      setStreaming(true);
      setStreamingText("");
      setLiveTools([]);
      setSuggestions([]);

      const clientMessageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const targetConvId = activeConvIdRef.current;

      const tempUserMsg: ChatDisplayMessage = {
        id: clientMessageId,
        role: "USER",
        content: trimmed,
        createdAt: new Date().toISOString()
      };
      setMessages((prev) => [...prev, tempUserMsg]);

      const controller = new AbortController();
      abortRef.current = controller;

      let resolvedConvId = targetConvId;
      let streamedRecs: GenieDisplayedDish[] | undefined;
      let streamedPreview: Record<string, unknown> | undefined;
      let streamedOrder: Record<string, unknown> | undefined;
      let streamedTrackingId: string | undefined;
      let highValueMsg: string | undefined;
      let cancelledMsg: string | undefined;
      let finalText = "";
      const collectedTrace: GenieToolTraceItem[] = [];

      try {
        await streamGenieChat(
          {
            conversationId: targetConvId,
            message: trimmed,
            clientMessageId
          },
          {
            signal: controller.signal,
            onEvent: (ev: GenieStreamEvent) => {
              if (ev.conversationId && ev.conversationId !== "unknown") {
                resolvedConvId = ev.conversationId;
                activeConvIdRef.current = ev.conversationId;
              }

              switch (ev.type) {
                case "tool.started": {
                  const toolName = String(ev.data.toolName ?? "");
                  const label = String(ev.data.label ?? toolName);
                  setLiveTools((prev) => [...prev, { toolName, label, status: "running" }]);
                  break;
                }
                case "tool.completed":
                case "tool.failed": {
                  const toolName = String(ev.data.toolName ?? "");
                  const label = String(ev.data.label ?? toolName);
                  const durationMs =
                    ev.data.durationMs !== undefined ? Number(ev.data.durationMs) : undefined;
                  const summary = String(ev.data.summary ?? "");
                  const errorCode =
                    typeof ev.data.errorCode === "string" ? ev.data.errorCode : undefined;
                  const status = normalizeToolStatus(ev.data.status, ev.type);
                  collectedTrace.push({
                    toolName,
                    label,
                    status: status === "running" ? "success" : status,
                    durationMs: durationMs ?? 0,
                    summary,
                    ...(errorCode ? { errorCode } : {})
                  });
                  setLiveTools((prev) => {
                    const idx = [...prev]
                      .reverse()
                      .findIndex((t) => t.toolName === toolName && t.status === "running");
                    if (idx === -1) return [...prev, { toolName, label, status, durationMs, summary, errorCode }];
                    const realIdx = prev.length - 1 - idx;
                    const copy = [...prev];
                    copy[realIdx] = { toolName, label, status, durationMs, summary, errorCode };
                    return copy;
                  });
                  break;
                }
                case "assistant.text.delta": {
                  const delta = String(ev.data.text ?? "");
                  finalText += delta;
                  setStreamingText((prev) => prev + delta);
                  break;
                }
                case "assistant.text.completed": {
                  finalText = String(ev.data.text ?? finalText);
                  setStreamingText(finalText);
                  break;
                }
                case "recommendations.ready": {
                  streamedRecs = hydrateRecommendations(ev.data.recommendations);
                  break;
                }
                case "cart.updated": {
                  void refreshCart();
                  if (typeof BroadcastChannel !== "undefined") {
                    const bc = new BroadcastChannel("twiggy_cart_sync");
                    bc.postMessage({ type: "cart_updated" });
                    bc.close();
                  }
                  break;
                }
                case "order.preview": {
                  streamedPreview = ev.data.orderPreview as Record<string, unknown>;
                  break;
                }
                case "order.additional_confirmation_required": {
                  highValueMsg = String(ev.data.message ?? "");
                  break;
                }
                case "order.placed": {
                  streamedOrder = ev.data.order as Record<string, unknown>;
                  streamedTrackingId = String(streamedOrder.order_id ?? "");
                  void refreshCart();
                  break;
                }
                case "order.tracking": {
                  const tr = ev.data.tracking as { order_id?: string };
                  if (tr?.order_id) streamedTrackingId = tr.order_id;
                  break;
                }
                case "order.cancelled": {
                  cancelledMsg = String(ev.data.message ?? "Order cancelled.");
                  break;
                }
                case "agent.error": {
                  const retryRaw = ev.data.retryAfterSeconds;
                  const retryAfterSeconds =
                    typeof retryRaw === "number" && Number.isFinite(retryRaw) && retryRaw > 0
                      ? Math.ceil(retryRaw)
                      : undefined;
                  setAgentError({
                    code: String(ev.data.code ?? "AGENT_ERROR"),
                    message: String(ev.data.message ?? "Genie encountered an error."),
                    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {})
                  });
                  setSuggestions([]);
                  setLastFailedInput(trimmed);
                  break;
                }
                case "agent.completed": {
                  const st = ev.data.state as AgentConversationState;
                  if (st) setConvState(st);
                  if (Array.isArray(ev.data.suggestions)) {
                    setSuggestions(ev.data.suggestions as string[]);
                  }
                  const msgId = String(ev.data.messageId ?? `asst_${Date.now()}`);
                  setMessages((prev) => [
                    ...prev,
                    {
                      id: msgId,
                      role: "ASSISTANT",
                      content: finalText || "Done.",
                      createdAt: new Date().toISOString(),
                      toolTrace: collectedTrace.length > 0 ? collectedTrace : undefined,
                      recommendations: streamedRecs,
                      orderPreview: streamedPreview,
                      highValueMessage: highValueMsg,
                      placedOrder: streamedOrder,
                      trackingOrderId: streamedTrackingId,
                      cancelledMessage: cancelledMsg
                    }
                  ]);
                  setStreamingText("");
                  setLiveTools([]);
                  break;
                }
              }
            }
          }
        );

        await loadConversations();
        return resolvedConvId;
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") {
          setStreamingText("");
          return resolvedConvId;
        }
        const apiErr = err instanceof ApiClientError ? err : null;
        const retryVal = apiErr?.details?.retryAfterSeconds;
        const retryAfterSeconds =
          typeof retryVal === "number" && Number.isFinite(retryVal) && retryVal > 0
            ? Math.ceil(retryVal)
            : undefined;
        setAgentError({
          code: apiErr?.code ?? "NETWORK_ERROR",
          message: apiErr?.message ?? "Connection interrupted while contacting Genie.",
          ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {})
        });
        setSuggestions([]);
        setLastFailedInput(trimmed);
        return resolvedConvId;
      } finally {
        abortRef.current = null;
        setStreaming(false);
      }
    },
    [streaming, refreshCart, loadConversations]
  );

  return {
    conversations,
    activeConversation,
    messages,
    convState,
    suggestions,
    loadingHistory,
    loadingConv,
    streaming,
    streamingText,
    liveTools,
    agentError,
    lastFailedInput,
    sendMessage,
    stopStreaming,
    openConversation,
    archiveConversation,
    loadConversations,
    clearError: () => setAgentError(null)
  };
}

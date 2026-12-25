import type {
  GenieChatRequest,
  GenieChatResponseData,
  GenieConversationDetail,
  GenieConversationSummary
} from "@twiggy-genie/shared";
import { ApiClientError } from "../lib/api";

async function requestGenie<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init.headers ?? {})
    }
  });
  const body = (await res.json().catch(() => null)) as {
    success?: boolean;
    data?: T;
    error?: { code?: string; message?: string; details?: Record<string, unknown> };
  } | null;

  if (!res.ok || !body?.success) {
    throw new ApiClientError(
      res.status,
      body?.error?.code ?? "REQUEST_FAILED",
      body?.error?.message ?? `Request failed (${res.status})`,
      body?.error?.details
    );
  }
  return body.data as T;
}

export const genieApi = {
  listConversations() {
    return requestGenie<{ conversations: GenieConversationSummary[] }>("/api/genie/conversations");
  },

  createConversation(title?: string) {
    return requestGenie<{ conversation: GenieConversationSummary }>("/api/genie/conversations", {
      method: "POST",
      body: JSON.stringify(title ? { title } : {})
    });
  },

  getConversation(conversationId: string) {
    return requestGenie<{ conversation: GenieConversationDetail }>(
      `/api/genie/conversations/${encodeURIComponent(conversationId)}`
    );
  },

  deleteConversation(conversationId: string) {
    return requestGenie<{ deleted: boolean }>(
      `/api/genie/conversations/${encodeURIComponent(conversationId)}`,
      { method: "DELETE" }
    );
  },

  sendChat(payload: GenieChatRequest) {
    return requestGenie<GenieChatResponseData>("/api/genie/chat", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }
};

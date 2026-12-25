import type { GenieChatRequest, GenieStreamEvent } from "@twiggy-genie/shared";
import { ApiClientError } from "../lib/api";

export interface StreamGenieOptions {
  signal?: AbortSignal;
  onEvent: (event: GenieStreamEvent) => void;
}

/**
 * Connects to POST /api/genie/chat/stream via authenticated fetch SSE
 * and emits parsed GenieStreamEvent frames incrementally.
 */
export async function streamGenieChat(
  payload: GenieChatRequest,
  options: StreamGenieOptions
): Promise<void> {
  const res = await fetch("/api/genie/chat/stream", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream"
    },
    body: JSON.stringify(payload),
    signal: options.signal
  });

  const contentType = res.headers.get("content-type") ?? "";
  if (!res.ok || !contentType.includes("text/event-stream")) {
    const body = (await res.json().catch(() => null)) as {
      error?: { code?: string; message?: string; details?: Record<string, unknown> };
    } | null;
    throw new ApiClientError(
      res.status,
      body?.error?.code ?? "STREAM_FAILED",
      body?.error?.message ?? `Streaming request failed (${res.status})`,
      body?.error?.details
    );
  }

  if (!res.body) {
    throw new ApiClientError(500, "STREAM_EMPTY", "Streaming response body unavailable.");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";

      for (const frame of frames) {
        const lines = frame.split("\n");
        let dataLine = "";
        for (const line of lines) {
          if (line.startsWith("data:")) {
            dataLine += line.slice(5).trim();
          }
        }
        if (!dataLine) continue;
        try {
          const parsed = JSON.parse(dataLine) as GenieStreamEvent;
          if (parsed && typeof parsed.type === "string") {
            options.onEvent(parsed);
          }
        } catch {
          // Ignore malformed keepalive/partial lines
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

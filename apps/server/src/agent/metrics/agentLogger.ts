export interface GenieLogEvent {
  event:
    | "genie_tool_completed"
    | "genie_tool_rejected"
    | "genie_turn_completed"
    | "genie_provider_error"
    | "genie_response_safety_blocked";
  correlationId: string;
  [key: string]: unknown;
}

const SENSITIVE_KEY_PATTERN =
  /(api[_-]?key|token|secret|password|cookie|authorization|confirmation_?id|address|headers)/i;

export function sanitizeLogPayload(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) continue;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      out[k] = sanitizeLogPayload(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function isAgentDiagnosticsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV !== "production" && env.AGENT_DIAGNOSTICS === "true";
}

export function logGenieEvent(
  payload: GenieLogEvent,
  sink: (line: string) => void = (line) => console.info(line)
): void {
  if (process.env.NODE_ENV === "test" && process.env.AGENT_LOG_IN_TESTS !== "true") {
    return;
  }
  const safe = sanitizeLogPayload(payload);
  sink(JSON.stringify({ timestamp: new Date().toISOString(), ...safe }));
}


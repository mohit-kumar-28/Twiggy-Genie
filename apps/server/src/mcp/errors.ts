import { ZodError } from "zod";
import { AppError } from "../utils/errors.js";

export interface McpToolErrorResult {
  [key: string]: unknown;
  isError: true;
  content: Array<{ type: "text"; text: string }>;
  structuredContent: {
    success: false;
    error: {
      code: string;
      message: string;
      details?: Record<string, unknown>;
      additional_confirmation_id?: string;
      total_amount_paise?: number;
      expires_at?: string;
    };
  };
}

function sanitizeDetails(details: Record<string, unknown>): Record<string, unknown> {
  const safe: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(details)) {
    if (
      k === "passwordHash" ||
      k === "tokenHash" ||
      k === "confirmationTokenHash" ||
      k === "additionalChallengeHash" ||
      k === "token"
    ) {
      continue;
    }
    safe[k] = v;
  }
  return safe;
}

/**
 * Maps internal commerce errors and Zod validation errors into sanitized MCP tool errors.
 * Never exposes stack traces, SQL queries, or internal credentials.
 */
export function toMcpToolError(err: unknown): McpToolErrorResult {
  if (err instanceof AppError) {
    const safeDetails = err.details ? sanitizeDetails(err.details) : undefined;
    const errorObj: McpToolErrorResult["structuredContent"]["error"] = {
      code: err.code,
      message: err.message
    };

    if (safeDetails && Object.keys(safeDetails).length > 0) {
      errorObj.details = safeDetails;
      if (err.code === "ADDITIONAL_CONFIRMATION_REQUIRED") {
        if (typeof safeDetails.additionalConfirmationId === "string") {
          errorObj.additional_confirmation_id = safeDetails.additionalConfirmationId;
        }
        if (typeof safeDetails.totalAmountPaise === "number") {
          errorObj.total_amount_paise = safeDetails.totalAmountPaise;
        }
        if (typeof safeDetails.expiresAt === "string") {
          errorObj.expires_at = safeDetails.expiresAt;
        }
      }
    }

    return {
      isError: true,
      content: [{ type: "text", text: `${err.code}: ${err.message}` }],
      structuredContent: {
        success: false,
        error: errorObj
      }
    };
  }

  if (err instanceof ZodError) {
    const message = err.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");
    return {
      isError: true,
      content: [{ type: "text", text: `VALIDATION_ERROR: ${message}` }],
      structuredContent: {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message
        }
      }
    };
  }

  return {
    isError: true,
    content: [{ type: "text", text: "INTERNAL_ERROR: Unable to complete the requested operation." }],
    structuredContent: {
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "Unable to complete the requested operation."
      }
    }
  };
}

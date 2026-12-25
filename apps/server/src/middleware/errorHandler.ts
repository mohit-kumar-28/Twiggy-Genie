import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../utils/errors.js";

/**
 * Centralized Express error handler returning standardized JSON error responses.
 * Never exposes internal stack traces, password hashes, or database credentials.
 */
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    if (err.statusCode === 401 && req.path.startsWith("/mcp")) {
      res.setHeader("WWW-Authenticate", 'Bearer realm="twiggy-genie-mcp"');
    }
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {})
      }
    });
    return;
  }

  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    const message = firstIssue?.message ?? "Invalid request payload.";
    res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message
      }
    });
    return;
  }

  // Handle Prisma unique constraint violations safely without leaking schema details.
  if (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: string }).code === "P2002"
  ) {
    res.status(409).json({
      success: false,
      error: {
        code: "CONFLICT",
        message: "A conflicting record already exists."
      }
    });
    return;
  }

  // Handle oversized JSON bodies from express.json().
  if (
    typeof err === "object" &&
    err !== null &&
    ((err as { status?: number }).status === 413 ||
      (err as { type?: string }).type === "entity.too.large")
  ) {
    res.status(413).json({
      success: false,
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "Request payload exceeds maximum allowed size."
      }
    });
    return;
  }

  // Handle malformed JSON bodies from express.json().
  if (err instanceof SyntaxError && "status" in err && (err as { status?: number }).status === 400) {
    res.status(400).json({
      success: false,
      error: {
        code: "INVALID_JSON",
        message: "Malformed JSON request body."
      }
    });
    return;
  }

  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred."
    }
  });
}

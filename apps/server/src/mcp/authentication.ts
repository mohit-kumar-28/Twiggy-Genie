import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { rateLimit } from "express-rate-limit";
import type { McpConfig } from "./config.js";
import type { McpAuthContext } from "./context.js";

/**
 * Validates Origin headers on browser-originated MCP requests while permitting
 * non-browser MCP clients (Inspector CLI, SDK clients, Claude Desktop) that omit Origin.
 */
export function createMcpOriginMiddleware(config: McpConfig) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const origin = req.headers.origin;
    if (origin && !config.allowedOrigins.includes(origin)) {
      res.status(403).json({
        success: false,
        error: {
          code: "FORBIDDEN_ORIGIN",
          message: "Untrusted Origin header."
        }
      });
      return;
    }

    const contentLength = Number.parseInt(req.headers["content-length"] ?? "0", 10);
    if (Number.isFinite(contentLength) && contentLength > config.maxRequestBytes) {
      res.status(413).json({
        success: false,
        error: {
          code: "PAYLOAD_TOO_LARGE",
          message: "MCP request payload exceeds maximum allowed size."
        }
      });
      return;
    }

    next();
  };
}

export function createMcpRateLimiter(config: McpConfig) {
  return rateLimit({
    windowMs: config.rateLimitWindowMs,
    max: config.rateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message: "Too many MCP requests. Please slow down."
      }
    }
  });
}

/**
 * Enforces strict Bearer token authentication for `/mcp` (never falls back to cookies).
 */
export function requireMcpBearer(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth || req.auth.authMethod !== "bearer" || !req.auth.tokenId || !req.auth.tokenType) {
    res.setHeader("WWW-Authenticate", 'Bearer realm="twiggy-genie-mcp"');
    res.status(401).json({
      success: false,
      error: {
        code: "AUTHENTICATION_REQUIRED",
        message: "A valid Bearer token is required to access /mcp."
      }
    });
    return;
  }

  next();
}

export function buildMcpAuthContext(req: Request): McpAuthContext {
  if (!req.auth || req.auth.authMethod !== "bearer" || !req.auth.tokenId || !req.auth.tokenType) {
    throw new Error("MCP bearer context unavailable.");
  }
  return {
    userId: req.auth.userId,
    tokenId: req.auth.tokenId,
    tokenType: req.auth.tokenType,
    isEvalUser: req.auth.isEvalUser,
    requestId: randomUUID()
  };
}

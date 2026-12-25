import type { IncomingMessage } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { PrismaClient } from "@prisma/client";
import { Router, type Request, type Response } from "express";
import {
  buildMcpAuthContext,
  createMcpOriginMiddleware,
  createMcpRateLimiter,
  requireMcpBearer
} from "./authentication.js";
import { getMcpConfig } from "./config.js";
import { createAuthenticatedMcpServer } from "./server.js";

/**
 * Stateless Streamable HTTP MCP router mounted at `/mcp`.
 * Every request authenticates via Bearer token, binds a request-isolated McpServer,
 * and cleans up the transport on response close.
 */
export function createMcpRouter(
  prisma: PrismaClient,
  clock: () => Date = () => new Date()
): Router {
  const router = Router();
  const config = getMcpConfig();

  if (!config.enabled) {
    router.all("/", (_req: Request, res: Response) => {
      res.status(503).json({
        success: false,
        error: {
          code: "MCP_DISABLED",
          message: "Remote MCP server is currently disabled."
        }
      });
    });
    return router;
  }

  router.use(createMcpOriginMiddleware(config));
  router.use(createMcpRateLimiter(config));
  router.use(requireMcpBearer);

  router.post("/", async (req: Request, res: Response) => {
    const startMs = Date.now();
    const auth = buildMcpAuthContext(req);
    const server = createAuthenticatedMcpServer(prisma, auth, clock);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined
    });

    req.setTimeout(config.requestTimeoutMs);
    res.setTimeout(config.requestTimeoutMs);

    res.on("close", () => {
      void transport.close().catch(() => {});
      void server.close().catch(() => {});
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req as unknown as IncomingMessage, res, req.body);
    } catch {
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: {
            code: -32603,
            message: "Internal server error"
          },
          id: null
        });
      }
    } finally {
      const rpcMethod =
        typeof req.body === "object" && req.body !== null && "method" in req.body
          ? String((req.body as { method?: unknown }).method ?? "unknown")
          : "unknown";
      const durationMs = Date.now() - startMs;
      if (process.env.NODE_ENV !== "test") {
        console.info(
          JSON.stringify({
            event: "mcp_request",
            requestId: auth.requestId,
            tokenType: auth.tokenType,
            rpcMethod,
            statusCode: res.statusCode,
            durationMs
          })
        );
      }
    }
  });

  router.get("/", (_req: Request, res: Response) => {
    res.setHeader("Allow", "POST");
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed. Use POST /mcp for stateless Streamable HTTP requests."
      },
      id: null
    });
  });

  router.delete("/", (_req: Request, res: Response) => {
    res.setHeader("Allow", "POST");
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed in stateless MCP mode."
      },
      id: null
    });
  });

  return router;
}

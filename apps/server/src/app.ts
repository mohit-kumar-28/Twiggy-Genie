import cors from "cors";
import express, { type Express, type Request, type Response } from "express";
import {
  HealthResponseSchema,
  ReservedEndpointResponseSchema,
  SIX_CITIES
} from "@twiggy-genie/shared";
import { checkDatabaseHealth, type DatabaseHealth } from "./db.js";
import { createMcpServer } from "./mcp.js";

export interface AppDependencies {
  checkDb?: () => Promise<DatabaseHealth>;
  corsOrigin?: string;
}

const RESERVED_ENDPOINTS = ["POST /api/eval/token", "/mcp"];

/**
 * Builds the Express application with health check and reserved Phase 1 routes.
 */
export function createApp(deps: AppDependencies = {}): Express {
  const app = express();
  const checkDb = deps.checkDb ?? (() => checkDatabaseHealth());
  const corsOrigin = deps.corsOrigin ?? process.env.CORS_ORIGIN ?? "http://localhost:5173";

  // Ensure the official MCP SDK server can be instantiated cleanly at startup.
  createMcpServer();

  app.use(cors({ origin: corsOrigin }));
  app.use(express.json());

  app.get("/health", async (_req: Request, res: Response) => {
    const database = await checkDb();
    const payload = HealthResponseSchema.parse({
      status: database.status === "connected" ? "ok" : "degraded",
      service: "twiggy-genie-server",
      version: "0.1.0",
      timestamp: new Date().toISOString(),
      cities: [...SIX_CITIES],
      database,
      reservedEndpoints: RESERVED_ENDPOINTS
    });

    res.status(database.status === "connected" ? 200 : 503).json(payload);
  });

  app.post("/api/eval/token", (_req: Request, res: Response) => {
    const payload = ReservedEndpointResponseSchema.parse({
      status: "reserved",
      endpoint: "POST /api/eval/token",
      message: "Reserved for evaluation token issuance in a later phase."
    });
    res.status(501).json(payload);
  });

  app.all("/mcp", (_req: Request, res: Response) => {
    const payload = ReservedEndpointResponseSchema.parse({
      status: "reserved",
      endpoint: "/mcp",
      message: "Reserved for remote MCP server transport in a later phase."
    });
    res.status(501).json(payload);
  });

  return app;
}

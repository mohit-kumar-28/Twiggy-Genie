import type { PrismaClient } from "@prisma/client";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express, type Request, type Response } from "express";
import helmet from "helmet";
import {
  HealthResponseSchema,
  SIX_CITIES
} from "@twiggy-genie/shared";
import { checkDatabaseHealth, prisma as defaultPrisma, type DatabaseHealth } from "./db.js";
import { createMcpRouter } from "./mcp/routes.js";
import { createBaseMcpServer } from "./mcp/server.js";
import {
  createAuthenticateMiddleware,
  requireCsrfProtection
} from "./middleware/authenticate.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { createAddressRouter } from "./modules/addresses/address.routes.js";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import { createCartRouter } from "./modules/cart/cart.routes.js";
import { createOrderRouter } from "./modules/checkout/checkout.routes.js";
import { createGenieRouter } from "./agent/agent.routes.js";
import { createDiscoveryRouter } from "./modules/discovery/discovery.routes.js";
import { createDishRouter } from "./modules/dishes/dish.routes.js";
import { createEvalRouter } from "./modules/eval/eval.routes.js";
import { createGroupRouter } from "./modules/groups/group.routes.js";
import { createPreferenceRouter } from "./modules/preferences/preference.routes.js";
import { createProfileRouter } from "./modules/profile/profile.routes.js";
import { createRestaurantRouter } from "./modules/restaurants/restaurant.routes.js";
import { createTokenRouter } from "./modules/tokens/token.routes.js";

export interface AppDependencies {
  prisma?: PrismaClient;
  checkDb?: () => Promise<DatabaseHealth>;
  corsOrigin?: string;
  clock?: () => Date;
}

const RESERVED_ENDPOINTS: string[] = [];

/**
 * Builds the Express application with security middleware, auth/profile/address/token/eval APIs,
 * health check, and remote Streamable HTTP MCP server.
 */
export function createApp(deps: AppDependencies = {}): Express {
  const app = express();
  app.set("trust proxy", 1);
  const db = deps.prisma ?? defaultPrisma;
  const checkDb = deps.checkDb ?? (() => checkDatabaseHealth(db));
  const corsOrigin =
    deps.corsOrigin ?? process.env.FRONTEND_URL ?? process.env.CORS_ORIGIN ?? "http://localhost:5173";
  const allowedOrigins = corsOrigin
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  // Ensure the official MCP SDK server can be instantiated cleanly at startup.
  createBaseMcpServer();

  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true
    })
  );
  app.use(express.json({ limit: "256kb" }));
  app.use(cookieParser());
  app.use(requireCsrfProtection(allowedOrigins));
  app.use(createAuthenticateMiddleware(db));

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

  app.use("/api/auth", createAuthRouter(db));
  app.use("/api/profile", createProfileRouter(db));
  app.use("/api/preferences", createPreferenceRouter(db, deps.clock));
  app.use("/api/addresses", createAddressRouter(db));
  app.use("/api/tokens", createTokenRouter(db));
  app.use("/api/eval", createEvalRouter(db));
  app.use("/api/restaurants", createRestaurantRouter(db, deps.clock));
  app.use("/api/dishes", createDishRouter(db, deps.clock));
  app.use("/api/discovery", createDiscoveryRouter(db, deps.clock));
  app.use("/api/cart", createCartRouter(db, deps.clock));
  app.use("/api/orders", createOrderRouter(db, deps.clock));
  app.use("/api/groups", createGroupRouter(db, deps.clock));
  app.use("/api/genie", createGenieRouter(db, deps.clock));
  app.use("/mcp", createMcpRouter(db, deps.clock));

  app.use(errorHandler);

  return app;
}

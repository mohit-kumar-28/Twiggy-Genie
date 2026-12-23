import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { LoginRequestSchema, RegisterRequestSchema } from "@twiggy-genie/shared";
import { requireAuth, requireSession } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validateRequest.js";
import { createAuthController } from "./auth.controller.js";

export function createAuthRouter(prisma: PrismaClient): Router {
  const router = Router();
  const controller = createAuthController(prisma);

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: Number(process.env.LOGIN_RATE_LIMIT_MAX ?? 30),
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: "TOO_MANY_REQUESTS",
        message: "Too many login attempts. Please try again later."
      }
    }
  });

  router.post("/register", validateBody(RegisterRequestSchema), controller.register);
  router.post("/login", loginLimiter, validateBody(LoginRequestSchema), controller.login);
  router.get("/me", requireAuth, controller.me);
  router.post("/logout", requireSession, controller.logout);
  router.post("/logout-all", requireSession, controller.logoutAll);

  return router;
}

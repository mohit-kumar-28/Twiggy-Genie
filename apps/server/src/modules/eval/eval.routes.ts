import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { EvalTokenRequestSchema } from "@twiggy-genie/shared";
import { validateBody } from "../../middleware/validateRequest.js";
import { createEvalController } from "./eval.controller.js";

export function createEvalRouter(prisma: PrismaClient): Router {
  const router = Router();
  const controller = createEvalController(prisma);

  // Generous rate limit to protect against abuse while allowing automated evaluation suites.
  const evalLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: Number(process.env.EVAL_RATE_LIMIT_MAX ?? 300),
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: "TOO_MANY_REQUESTS",
        message: "Evaluation token rate limit exceeded. Please retry shortly."
      }
    }
  });

  router.post("/token", evalLimiter, validateBody(EvalTokenRequestSchema), controller.issueToken);

  return router;
}

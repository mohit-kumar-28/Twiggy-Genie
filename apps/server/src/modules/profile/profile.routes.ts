import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { ProfileUpdateSchema } from "@twiggy-genie/shared";
import { requireAuth } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validateRequest.js";
import { createProfileController } from "./profile.controller.js";

export function createProfileRouter(prisma: PrismaClient): Router {
  const router = Router();
  const controller = createProfileController(prisma);

  router.get("/", requireAuth, controller.get);
  router.patch("/", requireAuth, validateBody(ProfileUpdateSchema), controller.update);

  return router;
}

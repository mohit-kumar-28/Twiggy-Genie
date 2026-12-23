import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { CreateApiTokenSchema } from "@twiggy-genie/shared";
import { requireSession } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validateRequest.js";
import { createTokenController } from "./token.controller.js";

export function createTokenRouter(prisma: PrismaClient): Router {
  const router = Router();
  const controller = createTokenController(prisma);

  router.use(requireSession);
  router.post("/", validateBody(CreateApiTokenSchema), controller.create);
  router.get("/", controller.list);
  router.delete("/:id", controller.revoke);

  return router;
}

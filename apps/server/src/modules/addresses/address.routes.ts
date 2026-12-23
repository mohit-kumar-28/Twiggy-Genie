import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { AddressCreateSchema, AddressUpdateSchema } from "@twiggy-genie/shared";
import { requireAuth } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validateRequest.js";
import { createAddressController } from "./address.controller.js";

export function createAddressRouter(prisma: PrismaClient): Router {
  const router = Router();
  const controller = createAddressController(prisma);

  router.use(requireAuth);
  router.get("/", controller.list);
  router.post("/", validateBody(AddressCreateSchema), controller.create);
  router.get("/:id", controller.getById);
  router.patch("/:id", validateBody(AddressUpdateSchema), controller.update);
  router.delete("/:id", controller.remove);
  router.patch("/:id/default", controller.setDefault);

  return router;
}

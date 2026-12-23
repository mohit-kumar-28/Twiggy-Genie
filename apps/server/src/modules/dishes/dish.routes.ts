import type { PrismaClient } from "@prisma/client";
import { Router, type NextFunction, type Request, type Response } from "express";
import { DishSearchQuerySchema } from "@twiggy-genie/shared";
import { requireAuth } from "../../middleware/authenticate.js";
import { getDishDetails, searchDishes } from "../discovery/discovery.service.js";

export function createDishRouter(
  prisma: PrismaClient,
  clock: () => Date = () => new Date()
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/search", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = DishSearchQuerySchema.parse(req.query);
      const data = await searchDishes(prisma, req.auth!.userId, parsed, clock());
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:dishId", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const addressId =
        typeof req.query.addressId === "string" ? req.query.addressId : undefined;
      const data = await getDishDetails(
        prisma,
        req.auth!.userId,
        String(req.params.dishId),
        addressId,
        clock()
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

import type { PrismaClient } from "@prisma/client";
import { Router, type NextFunction, type Request, type Response } from "express";
import {
  RestaurantDiscoveryQuerySchema,
  RestaurantMenuQuerySchema
} from "@twiggy-genie/shared";
import { requireAuth } from "../../middleware/authenticate.js";
import {
  discoverRestaurants,
  getRestaurantDetails,
  getRestaurantMenu
} from "../discovery/discovery.service.js";

export function createRestaurantRouter(
  prisma: PrismaClient,
  clock: () => Date = () => new Date()
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = RestaurantDiscoveryQuerySchema.parse(req.query);
      const data = await discoverRestaurants(prisma, req.auth!.userId, parsed, clock());
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    "/:restaurantId",
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const addressId =
          typeof req.query.addressId === "string" ? req.query.addressId : undefined;
        const restaurant = await getRestaurantDetails(
          prisma,
          req.auth!.userId,
          String(req.params.restaurantId),
          addressId,
          clock()
        );
        res.status(200).json({ success: true, data: { restaurant } });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/:restaurantId/menu",
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const parsed = RestaurantMenuQuerySchema.parse(req.query);
        const data = await getRestaurantMenu(
          prisma,
          req.auth!.userId,
          String(req.params.restaurantId),
          parsed,
          clock()
        );
        res.status(200).json({ success: true, data });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

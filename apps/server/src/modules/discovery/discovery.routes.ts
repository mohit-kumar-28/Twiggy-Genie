import type { PrismaClient } from "@prisma/client";
import { Router, type NextFunction, type Request, type Response } from "express";
import { FlexibleCitySchema } from "@twiggy-genie/shared";
import { requireAuth } from "../../middleware/authenticate.js";
import {
  getDiscoveryFilters,
  getDiscoveryRecommendations
} from "./discovery.service.js";

export function createDiscoveryRouter(
  prisma: PrismaClient,
  clock: () => Date = () => new Date()
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get(
    "/recommendations",
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const city =
          typeof req.query.city === "string" && req.query.city.trim()
            ? FlexibleCitySchema.parse(req.query.city)
            : undefined;
        const addressId =
          typeof req.query.addressId === "string" ? req.query.addressId : undefined;
        const data = await getDiscoveryRecommendations(
          prisma,
          req.auth!.userId,
          { city, addressId },
          clock()
        );
        res.status(200).json({ success: true, data });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/filters",
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const city =
          typeof req.query.city === "string" && req.query.city.trim()
            ? FlexibleCitySchema.parse(req.query.city)
            : undefined;
        const data = await getDiscoveryFilters(prisma, req.auth!.userId, city);
        res.status(200).json({ success: true, data });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

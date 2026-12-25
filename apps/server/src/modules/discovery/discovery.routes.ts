import type { PrismaClient } from "@prisma/client";
import { Router, type NextFunction, type Request, type Response } from "express";
import { FlexibleCitySchema } from "@twiggy-genie/shared";
import { requireAuth } from "../../middleware/authenticate.js";
import { getContextualRecommendations } from "../context/contextualRecommendations.service.js";
import { getMealContext } from "../context/mealContext.service.js";
import { getCityWeather } from "../context/weather.service.js";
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
    "/context",
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const now = clock();
        const city =
          typeof req.query.city === "string" && req.query.city.trim()
            ? FlexibleCitySchema.parse(req.query.city)
            : "Bengaluru";
        const meal = getMealContext(now);
        const weatherRes = await getCityWeather(city, { now });
        res.status(200).json({
          success: true,
          data: {
            city,
            mealPeriod: meal.mealPeriod,
            mealLabel: meal.label,
            weatherAvailable: weatherRes.weatherAvailable,
            weather: weatherRes.weather
          }
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/contextual-recommendations",
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const city =
          typeof req.query.city === "string" && req.query.city.trim()
            ? FlexibleCitySchema.parse(req.query.city)
            : undefined;
        const maxPriceRupees =
          typeof req.query.maxPrice === "string" ? Number(req.query.maxPrice) : undefined;
        const data = await getContextualRecommendations(
          prisma,
          req.auth!.userId,
          {
            city,
            maxPriceRupees: Number.isFinite(maxPriceRupees) ? maxPriceRupees : undefined
          },
          clock
        );
        res.status(200).json({ success: true, data });
      } catch (err) {
        next(err);
      }
    }
  );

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

import type { PrismaClient } from "@prisma/client";
import {
  AddFavoriteDishSchema,
  AddFavoriteRestaurantSchema,
  PrepareReorderSchema,
  ResetMemorySchema,
  UpdatePreferenceSettingsSchema
} from "@twiggy-genie/shared";
import { Router } from "express";
import { requireAuth } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validateRequest.js";
import {
  addFavoriteDish,
  addFavoriteRestaurant,
  getOrCreatePreferenceSettings,
  getUserPreferenceSummary,
  getUsualOrder,
  listFavorites,
  prepareSafeReorder,
  removeFavoriteDish,
  removeFavoriteRestaurant,
  resetPreferenceMemory,
  updatePreferenceSettings
} from "./preferenceMemory.service.js";

export function createPreferenceRouter(
  prisma: PrismaClient,
  clock: () => Date = () => new Date()
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/", async (req, res, next) => {
    try {
      const settings = await getOrCreatePreferenceSettings(prisma, req.auth!.userId);
      res.status(200).json({ success: true, data: settings });
    } catch (err) {
      next(err);
    }
  });

  router.patch("/", validateBody(UpdatePreferenceSettingsSchema), async (req, res, next) => {
    try {
      const settings = await updatePreferenceSettings(prisma, req.auth!.userId, req.body);
      res.status(200).json({ success: true, data: settings });
    } catch (err) {
      next(err);
    }
  });

  router.get("/summary", async (req, res, next) => {
    try {
      const summary = await getUserPreferenceSummary(prisma, req.auth!.userId, clock);
      res.status(200).json({ success: true, data: summary });
    } catch (err) {
      next(err);
    }
  });

  router.get("/usual", async (req, res, next) => {
    try {
      const restaurantId =
        typeof req.query.restaurantId === "string" ? req.query.restaurantId : undefined;
      const usual = await getUsualOrder(prisma, req.auth!.userId, restaurantId, clock);
      res.status(200).json({ success: true, data: usual });
    } catch (err) {
      next(err);
    }
  });

  router.get("/favorites", async (req, res, next) => {
    try {
      const favs = await listFavorites(prisma, req.auth!.userId);
      res.status(200).json({ success: true, data: favs });
    } catch (err) {
      next(err);
    }
  });

  router.post("/favorites/dishes", validateBody(AddFavoriteDishSchema), async (req, res, next) => {
    try {
      const created = await addFavoriteDish(prisma, req.auth!.userId, req.body.dishId);
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/favorites/dishes/:dishId", async (req, res, next) => {
    try {
      await removeFavoriteDish(prisma, req.auth!.userId, String(req.params.dishId));
      res.status(200).json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/favorites/restaurants",
    validateBody(AddFavoriteRestaurantSchema),
    async (req, res, next) => {
      try {
        const created = await addFavoriteRestaurant(
          prisma,
          req.auth!.userId,
          req.body.restaurantId
        );
        res.status(201).json({ success: true, data: created });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete("/favorites/restaurants/:restaurantId", async (req, res, next) => {
    try {
      await removeFavoriteRestaurant(prisma, req.auth!.userId, String(req.params.restaurantId));
      res.status(200).json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  router.post("/reset-memory", validateBody(ResetMemorySchema), async (req, res, next) => {
    try {
      const settings = await resetPreferenceMemory(prisma, req.auth!.userId, clock);
      res.status(200).json({ success: true, data: settings });
    } catch (err) {
      next(err);
    }
  });

  router.post("/reorder", validateBody(PrepareReorderSchema), async (req, res, next) => {
    try {
      const result = await prepareSafeReorder(prisma, req.auth!.userId, req.body, clock);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

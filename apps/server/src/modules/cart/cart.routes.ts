import type { PrismaClient } from "@prisma/client";
import { Router, type NextFunction, type Request, type Response } from "express";
import {
  AddCartItemSchema,
  SubstituteCartItemSchema,
  UpdateCartItemSchema,
  type AddCartItemRequest,
  type SubstituteCartItemRequest,
  type UpdateCartItemRequest
} from "@twiggy-genie/shared";
import { requireAuth } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validateRequest.js";
import {
  addItemToCart,
  clearCart,
  getActiveCart,
  removeCartItem,
  substituteCartItem,
  updateCartItemQuantity
} from "./cart.service.js";

export function createCartRouter(
  prisma: PrismaClient,
  clock: () => Date = () => new Date()
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const cart = await getActiveCart(prisma, req.auth!.userId, clock());
      res.status(200).json({ success: true, data: { cart } });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/items",
    validateBody(AddCartItemSchema),
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const cart = await addItemToCart(
          prisma,
          req.auth!.userId,
          req.body as AddCartItemRequest,
          clock()
        );
        res.status(200).json({ success: true, data: { cart } });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/items/:itemId",
    validateBody(UpdateCartItemSchema),
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const cart = await updateCartItemQuantity(
          prisma,
          req.auth!.userId,
          String(req.params.itemId),
          req.body as UpdateCartItemRequest,
          clock()
        );
        res.status(200).json({ success: true, data: { cart } });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    "/items/:itemId",
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const cart = await removeCartItem(
          prisma,
          req.auth!.userId,
          String(req.params.itemId),
          clock()
        );
        res.status(200).json({ success: true, data: { cart } });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete("/", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const cart = await clearCart(prisma, req.auth!.userId, clock());
      res.status(200).json({ success: true, data: { cart } });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/substitute",
    validateBody(SubstituteCartItemSchema),
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const cart = await substituteCartItem(
          prisma,
          req.auth!.userId,
          req.body as SubstituteCartItemRequest,
          clock()
        );
        res.status(200).json({ success: true, data: { cart } });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

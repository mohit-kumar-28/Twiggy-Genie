import type { PrismaClient } from "@prisma/client";
import { Router, type NextFunction, type Request, type Response } from "express";
import {
  CancelOrderRequestSchema,
  OrderListQuerySchema,
  OrderPreviewRequestSchema,
  PlaceOrderRequestSchema,
  type CancelOrderRequest,
  type OrderPreviewRequest,
  type PlaceOrderRequest
} from "@twiggy-genie/shared";
import { requireAuth } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validateRequest.js";
import { createOrderSseController } from "../events/orderSse.controller.js";
import { getOrderDetails, listOrders } from "../orders/order.service.js";
import { cancelOrder, trackOrder } from "../orders/orderTracking.service.js";
import { placeOrder, previewOrder } from "./checkout.service.js";

export function createOrderRouter(
  prisma: PrismaClient,
  clock: () => Date = () => new Date()
): Router {
  const router = Router();
  const sseController = createOrderSseController(prisma, clock);
  router.use(requireAuth);

  // Register static /events before /:orderId so it is never shadowed
  router.get("/events", sseController.streamUserOrders);

  router.post(
    "/preview",
    validateBody(OrderPreviewRequestSchema),
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const preview = await previewOrder(
          prisma,
          req.auth!.userId,
          req.body as OrderPreviewRequest,
          clock()
        );
        res.status(200).json({ success: true, data: preview });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/",
    validateBody(PlaceOrderRequestSchema),
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const order = await placeOrder(
          prisma,
          req.auth!.userId,
          req.body as PlaceOrderRequest,
          clock()
        );
        res.status(201).json({ success: true, data: order });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get("/", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = OrderListQuerySchema.parse(req.query);
      const data = await listOrders(prisma, req.auth!.userId, parsed, clock());
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    "/:orderId/track",
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const tracking = await trackOrder(
          prisma,
          req.auth!.userId,
          String(req.params.orderId),
          clock()
        );
        res.status(200).json({ success: true, data: tracking });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/:orderId/cancel",
    validateBody(CancelOrderRequestSchema),
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const body = req.body as CancelOrderRequest;
        const tracking = await cancelOrder(
          prisma,
          req.auth!.userId,
          String(req.params.orderId),
          body.reason,
          clock()
        );
        res.status(200).json({ success: true, data: tracking });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get("/:orderId/events", sseController.streamOrder);

  router.get(
    "/:orderId",
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const order = await getOrderDetails(
          prisma,
          req.auth!.userId,
          String(req.params.orderId)
        );
        res.status(200).json({ success: true, data: { order } });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

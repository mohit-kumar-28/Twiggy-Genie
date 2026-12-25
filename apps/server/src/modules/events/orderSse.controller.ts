import type { PrismaClient } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { OrderSseEventPayloadSchema } from "@twiggy-genie/shared";
import {
  canCancelOrder,
  getOrderProgress,
  getStatusMessage,
  isTerminalStatus
} from "../orders/orderStateMachine.service.js";
import { trackOrder } from "../orders/orderTracking.service.js";
import { orderEventBus, type PublishedOrderEvent } from "./orderEvents.service.js";

function writeSseFrame(
  res: Response,
  id: number | string,
  event: string,
  data: unknown
): void {
  res.write(`id: ${id}\n`);
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

export function createOrderSseController(
  prisma: PrismaClient,
  clock: () => Date = () => new Date()
) {
  return {
    streamOrder: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      const userId = req.auth!.userId;
      const orderId = String(req.params.orderId);

      try {
        const tracking = await trackOrder(prisma, userId, orderId, clock());

        res.status(200);
        res.setHeader("Content-Type", "text/event-stream");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("X-Accel-Buffering", "no");
        res.flushHeaders?.();

        let lastSentVersion = tracking.statusVersion;

        // Send initial authoritative snapshot
        writeSseFrame(res, tracking.statusVersion, "order.snapshot", tracking);

        // Recover any missed events if Last-Event-ID was provided
        const lastEventHeader = req.headers["last-event-id"];
        const lastEventId =
          typeof lastEventHeader === "string" ? Number(lastEventHeader) : Number.NaN;
        if (Number.isInteger(lastEventId) && lastEventId > 0 && lastEventId < tracking.statusVersion) {
          for (const entry of tracking.timeline) {
            if (entry.eventSequence > lastEventId) {
              const recovered = OrderSseEventPayloadSchema.parse({
                orderId: tracking.orderId,
                previousStatus: entry.previousStatus,
                status: entry.status,
                statusVersion: entry.eventSequence,
                timestamp: entry.timestamp,
                remainingSeconds: tracking.remainingSeconds,
                progressPercentage: getOrderProgress(entry.status),
                canCancel: canCancelOrder(entry.status),
                isTerminal: isTerminalStatus(entry.status),
                message: getStatusMessage(entry.status)
              });
              const evtName =
                entry.status === "CANCELLED"
                  ? "order.cancelled"
                  : entry.status === "DELIVERED"
                    ? "order.delivered"
                    : "order.status_changed";
              writeSseFrame(res, entry.eventSequence, evtName, recovered);
              lastSentVersion = Math.max(lastSentVersion, entry.eventSequence);
            }
          }
        }

        const unsubscribe = orderEventBus.subscribeOrder(orderId, (evt: PublishedOrderEvent) => {
          if (evt.userId !== userId || res.writableEnded) return;
          if (evt.payload.statusVersion <= lastSentVersion) return;
          lastSentVersion = evt.payload.statusVersion;
          const validated = OrderSseEventPayloadSchema.parse(evt.payload);
          writeSseFrame(res, validated.statusVersion, evt.eventType, validated);
        });

        const heartbeat = setInterval(() => {
          if (!res.writableEnded) {
            res.write(`: heartbeat ${Date.now()}\n\n`);
          }
        }, 15_000);
        heartbeat.unref();

        let cleanedUp = false;
        const cleanup = () => {
          if (cleanedUp) return;
          cleanedUp = true;
          clearInterval(heartbeat);
          unsubscribe();
          if (!res.writableEnded) {
            res.end();
          }
        };

        req.on("close", cleanup);
        res.on("close", cleanup);
      } catch (err) {
        next(err);
      }
    },

    streamUserOrders: async (req: Request, res: Response): Promise<void> => {
      const userId = req.auth!.userId;

      res.status(200);
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();

      const seen = new Map<string, number>();

      const unsubscribe = orderEventBus.subscribeUser(userId, (evt: PublishedOrderEvent) => {
        const prev = seen.get(evt.payload.orderId) ?? 0;
        if (evt.payload.statusVersion <= prev) return;
        seen.set(evt.payload.orderId, evt.payload.statusVersion);
        const validated = OrderSseEventPayloadSchema.parse(evt.payload);
        writeSseFrame(res, validated.statusVersion, evt.eventType, validated);
      });

      const heartbeat = setInterval(() => {
        res.write(`: heartbeat ${Date.now()}\n\n`);
      }, 15_000);
      heartbeat.unref();

      req.on("close", () => {
        clearInterval(heartbeat);
        unsubscribe();
        res.end();
      });
    }
  };
}

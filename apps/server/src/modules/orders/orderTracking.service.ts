import type { Order, OrderStatusHistory, PrismaClient } from "@prisma/client";
import type {
  OrderSseEventPayload,
  OrderTrackingView
} from "@twiggy-genie/shared";
import { AppError, NotFoundError } from "../../utils/errors.js";
import { orderEventBus } from "../events/orderEvents.service.js";
import { getSimulatorConfig, type SimulatorConfig } from "../simulator/simulatorConfig.js";
import {
  canCancelOrder,
  canTransition,
  getCancellationReason,
  getOrderProgress,
  getStatusMessage,
  isTerminalStatus
} from "./orderStateMachine.service.js";

export function buildOrderTrackingView(
  order: Order & {
    restaurant: { id: string; name: string; cuisine: string; city: string };
    statusHistory: OrderStatusHistory[];
  },
  now: Date = new Date(),
  config: SimulatorConfig = getSimulatorConfig()
): OrderTrackingView {
  const restSnap = (order.restaurantSnapshot as {
    id: string;
    name: string;
    cuisine?: string;
    city?: string;
  } | null) ?? order.restaurant;

  const terminal = isTerminalStatus(order.status);
  const targetDelivery = order.simulatedDeliveryAt ?? order.estimatedDeliveryAt;
  const remainingSeconds =
    terminal || !targetDelivery
      ? 0
      : Math.max(0, Math.ceil((targetDelivery.getTime() - now.getTime()) / 1000));

  return {
    orderId: order.id,
    status: order.status,
    statusVersion: order.statusVersion,
    restaurant: restSnap,
    placedAt: order.placedAt.toISOString(),
    estimatedDeliveryMinutes: order.estimatedDeliveryMinutes,
    estimatedDeliveryAt: order.estimatedDeliveryAt?.toISOString() ?? null,
    simulationMode: config.mode,
    simulatedDeliveryAt: order.simulatedDeliveryAt?.toISOString() ?? null,
    remainingSeconds,
    progressPercentage: getOrderProgress(order.status),
    canCancel: canCancelOrder(order.status),
    cancellationReason: getCancellationReason(order.status),
    orderCancellationReason: order.cancellationReason,
    isTerminal: terminal,
    isSimulated: true,
    timeline: order.statusHistory.map((h) => ({
      id: h.id,
      previousStatus: h.previousStatus,
      status: h.status,
      timestamp: h.timestamp.toISOString(),
      notes: h.notes,
      source: h.source,
      eventSequence: h.eventSequence
    }))
  };
}

/**
 * Retrieves real-time tracking details for an order owned by `userId`.
 * Reusable across REST and future MCP `track_order`.
 */
export async function trackOrder(
  prisma: PrismaClient,
  userId: string,
  orderId: string,
  now: Date = new Date()
): Promise<OrderTrackingView> {
  const order = await prisma.order.findFirst({
    where: { id: orderId, userId },
    include: {
      restaurant: { select: { id: true, name: true, cuisine: true, city: true } },
      statusHistory: { orderBy: [{ eventSequence: "asc" }, { timestamp: "asc" }] }
    }
  });

  if (!order) {
    throw new NotFoundError("Order not found.", "ORDER_NOT_FOUND");
  }

  return buildOrderTrackingView(order, now);
}

/**
 * Atomically cancels an eligible order (`PLACED` or `ACCEPTED`) owned by `userId`.
 * Reusable across REST and future MCP `cancel_order`.
 */
export async function cancelOrder(
  prisma: PrismaClient,
  userId: string,
  orderId: string,
  reason: string,
  now: Date = new Date()
): Promise<OrderTrackingView> {
  const updatedOrder = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM orders WHERE id = ${orderId} FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new NotFoundError("Order not found.", "ORDER_NOT_FOUND");
    }

    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: {
        statusHistory: { orderBy: { eventSequence: "desc" }, take: 1 }
      }
    });

    if (order.userId !== userId) {
      throw new NotFoundError("Order not found.", "ORDER_NOT_FOUND");
    }

    if (order.status === "CANCELLED") {
      throw new AppError(
        409,
        "ORDER_ALREADY_CANCELLED",
        "This order has already been cancelled.",
        { currentStatus: order.status }
      );
    }

    if (order.status === "DELIVERED") {
      throw new AppError(
        409,
        "ORDER_ALREADY_DELIVERED",
        "This order has already been delivered and cannot be cancelled.",
        { currentStatus: order.status }
      );
    }

    if (!canTransition(order.status, "CANCELLED") || !canCancelOrder(order.status)) {
      throw new AppError(
        409,
        "CANCELLATION_NOT_ALLOWED",
        `This order can no longer be cancelled because ${getCancellationReason(order.status)?.toLowerCase() ?? "it is already in progress."}`,
        { currentStatus: order.status }
      );
    }

    const prevStatus = order.status;
    const nextVersion = order.statusVersion + 1;
    const nextSequence = (order.statusHistory[0]?.eventSequence ?? 0) + 1;

    await tx.order.update({
      where: { id: order.id },
      data: {
        status: "CANCELLED",
        statusVersion: nextVersion,
        cancelledAt: now,
        cancellationReason: reason,
        cancelledBy: userId,
        nextTransitionAt: null
      }
    });

    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        previousStatus: prevStatus,
        status: "CANCELLED",
        timestamp: now,
        notes: reason,
        source: "USER",
        eventSequence: nextSequence
      }
    });

    return {
      orderId: order.id,
      previousStatus: prevStatus,
      statusVersion: nextVersion
    };
  });

  // Publish SSE event ONLY after successful transaction commit
  const tracking = await trackOrder(prisma, userId, updatedOrder.orderId, now);
  const ssePayload: OrderSseEventPayload = {
    orderId: tracking.orderId,
    previousStatus: updatedOrder.previousStatus,
    status: "CANCELLED",
    statusVersion: tracking.statusVersion,
    timestamp: now.toISOString(),
    remainingSeconds: 0,
    progressPercentage: 0,
    canCancel: false,
    isTerminal: true,
    message: getStatusMessage("CANCELLED")
  };

  orderEventBus.publish({
    eventType: "order.cancelled",
    userId,
    payload: ssePayload,
    genieUpdate: {
      type: "order_update",
      orderId: tracking.orderId,
      status: "CANCELLED",
      message: getStatusMessage("CANCELLED"),
      timestamp: now.toISOString()
    }
  });

  return tracking;
}

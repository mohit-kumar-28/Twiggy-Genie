import type { OrderStatus } from "@prisma/client";
import type { SimulatorConfig } from "../simulator/simulatorConfig.js";

const ALLOWED_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PLACED: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["PREPARING", "CANCELLED"],
  PREPARING: ["OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: []
};

const NEXT_PROGRESS_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  PLACED: "ACCEPTED",
  ACCEPTED: "PREPARING",
  PREPARING: "OUT_FOR_DELIVERY",
  OUT_FOR_DELIVERY: "DELIVERED"
};

const PROGRESS_MAP: Record<OrderStatus, number> = {
  PLACED: 10,
  ACCEPTED: 25,
  PREPARING: 50,
  OUT_FOR_DELIVERY: 80,
  DELIVERED: 100,
  CANCELLED: 0
};

const STATUS_MESSAGES: Record<OrderStatus, string> = {
  PLACED: "Your order has been placed.",
  ACCEPTED: "Your order has been accepted.",
  PREPARING: "Your food is being prepared.",
  OUT_FOR_DELIVERY: "Your order is on the way.",
  DELIVERED: "Your order has been delivered.",
  CANCELLED: "Your order has been cancelled."
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function getNextStatus(status: OrderStatus): OrderStatus | null {
  return NEXT_PROGRESS_STATUS[status] ?? null;
}

export function isTerminalStatus(status: OrderStatus): boolean {
  return status === "DELIVERED" || status === "CANCELLED";
}

export function canCancelOrder(status: OrderStatus): boolean {
  return status === "PLACED" || status === "ACCEPTED";
}

export function getCancellationReason(status: OrderStatus): string | null {
  if (canCancelOrder(status)) return null;
  switch (status) {
    case "PREPARING":
      return "Food preparation has started.";
    case "OUT_FOR_DELIVERY":
      return "Your order is already out for delivery.";
    case "DELIVERED":
      return "Your order has already been delivered.";
    case "CANCELLED":
      return "Your order has already been cancelled.";
    default:
      return "Cancellation is not available for this order.";
  }
}

export function getOrderProgress(status: OrderStatus): number {
  return PROGRESS_MAP[status];
}

export function getStatusMessage(status: OrderStatus): string {
  return STATUS_MESSAGES[status];
}

/**
 * Returns the delay in seconds between `fromStatus` and its next progression state.
 */
export function getTransitionDelaySeconds(
  fromStatus: OrderStatus,
  estimatedDeliveryMinutes: number,
  config: SimulatorConfig
): number | null {
  if (isTerminalStatus(fromStatus)) return null;

  if (config.mode === "eta") {
    const totalSec = Math.max(60, estimatedDeliveryMinutes * 60);
    switch (fromStatus) {
      case "PLACED":
        return Math.max(5, Math.round(totalSec * 0.1));
      case "ACCEPTED":
        return Math.max(10, Math.round(totalSec * 0.15));
      case "PREPARING":
        return Math.max(15, Math.round(totalSec * 0.45));
      case "OUT_FOR_DELIVERY":
        return Math.max(15, Math.round(totalSec * 0.3));
      default:
        return null;
    }
  }

  switch (fromStatus) {
    case "PLACED":
      return config.acceptDelaySeconds;
    case "ACCEPTED":
      return config.preparingDelaySeconds;
    case "PREPARING":
      return config.outForDeliveryDelaySeconds;
    case "OUT_FOR_DELIVERY":
      return config.deliveredDelaySeconds;
    default:
      return null;
  }
}

export function getNextTransitionAt(
  fromStatus: OrderStatus,
  fromTime: Date,
  estimatedDeliveryMinutes: number,
  config: SimulatorConfig
): Date | null {
  const delaySec = getTransitionDelaySeconds(fromStatus, estimatedDeliveryMinutes, config);
  if (delaySec === null) return null;
  return new Date(fromTime.getTime() + delaySec * 1000);
}

export function computeSimulatedDeliveryAt(
  placedAt: Date,
  estimatedDeliveryMinutes: number,
  config: SimulatorConfig
): Date {
  const totalSec =
    (getTransitionDelaySeconds("PLACED", estimatedDeliveryMinutes, config) ?? 0) +
    (getTransitionDelaySeconds("ACCEPTED", estimatedDeliveryMinutes, config) ?? 0) +
    (getTransitionDelaySeconds("PREPARING", estimatedDeliveryMinutes, config) ?? 0) +
    (getTransitionDelaySeconds("OUT_FOR_DELIVERY", estimatedDeliveryMinutes, config) ?? 0);
  return new Date(placedAt.getTime() + totalSec * 1000);
}

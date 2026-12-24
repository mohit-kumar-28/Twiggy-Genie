import type { OrderStatus, PrismaClient } from "@prisma/client";
import type { OrderSseEventPayload } from "@twiggy-genie/shared";
import { orderEventBus, type PublishedOrderEvent } from "../events/orderEvents.service.js";
import {
  canTransition,
  getNextStatus,
  getNextTransitionAt,
  getOrderProgress,
  getStatusMessage,
  isTerminalStatus
} from "../orders/orderStateMachine.service.js";
import { getSimulatorConfig, type SimulatorConfig } from "./simulatorConfig.js";

const MAX_CATCHUP_STEPS_PER_ORDER = 4;

/**
 * Processes due order transitions in PostgreSQL using `FOR UPDATE SKIP LOCKED`.
 * Safe for concurrent simulator workers and restart catch-up.
 */
export async function runSimulatorTick(
  prisma: PrismaClient,
  now: Date = new Date(),
  config: SimulatorConfig = getSimulatorConfig()
): Promise<{ transitionedCount: number }> {
  const eventsToPublish: PublishedOrderEvent[] = [];

  await prisma.$transaction(async (tx) => {
    const dueOrders = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM orders
      WHERE status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY')
        AND next_transition_at IS NOT NULL
        AND next_transition_at <= ${now}
      ORDER BY next_transition_at ASC
      LIMIT ${config.batchSize}
      FOR UPDATE SKIP LOCKED
    `;

    for (const row of dueOrders) {
      const order = await tx.order.findUnique({
        where: { id: row.id },
        include: {
          statusHistory: { orderBy: { eventSequence: "desc" }, take: 1 }
        }
      });

      if (!order || isTerminalStatus(order.status) || !order.nextTransitionAt) {
        continue;
      }

      let currentStatus: OrderStatus = order.status;
      let currentVersion = order.statusVersion;
      let currentSeq = order.statusHistory[0]?.eventSequence ?? 1;
      let scheduledAt: Date | null = order.nextTransitionAt;
      let steps = 0;

      while (
        !isTerminalStatus(currentStatus) &&
        scheduledAt !== null &&
        scheduledAt <= now &&
        steps < MAX_CATCHUP_STEPS_PER_ORDER
      ) {
        const nextStatus = getNextStatus(currentStatus);
        if (!nextStatus || !canTransition(currentStatus, nextStatus)) {
          break;
        }

        const transitionTime = scheduledAt;
        const nextScheduledAt = getNextTransitionAt(
          nextStatus,
          transitionTime,
          order.estimatedDeliveryMinutes,
          config
        );

        currentVersion += 1;
        currentSeq += 1;

        const updateData: {
          status: OrderStatus;
          statusVersion: number;
          nextTransitionAt: Date | null;
          acceptedAt?: Date;
          preparingAt?: Date;
          outForDeliveryAt?: Date;
          deliveredAt?: Date;
        } = {
          status: nextStatus,
          statusVersion: currentVersion,
          nextTransitionAt: nextScheduledAt
        };

        if (nextStatus === "ACCEPTED") updateData.acceptedAt = transitionTime;
        if (nextStatus === "PREPARING") updateData.preparingAt = transitionTime;
        if (nextStatus === "OUT_FOR_DELIVERY") updateData.outForDeliveryAt = transitionTime;
        if (nextStatus === "DELIVERED") updateData.deliveredAt = transitionTime;

        await tx.order.update({
          where: { id: order.id },
          data: updateData
        });

        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            previousStatus: currentStatus,
            status: nextStatus,
            timestamp: transitionTime,
            notes: getStatusMessage(nextStatus),
            source: "SIMULATOR",
            eventSequence: currentSeq
          }
        });

        const targetDelivery = order.simulatedDeliveryAt ?? order.estimatedDeliveryAt;
        const remainingSeconds =
          isTerminalStatus(nextStatus) || !targetDelivery
            ? 0
            : Math.max(0, Math.ceil((targetDelivery.getTime() - transitionTime.getTime()) / 1000));

        const ssePayload: OrderSseEventPayload = {
          orderId: order.id,
          previousStatus: currentStatus,
          status: nextStatus,
          statusVersion: currentVersion,
          timestamp: transitionTime.toISOString(),
          remainingSeconds,
          progressPercentage: getOrderProgress(nextStatus),
          canCancel: nextStatus === "PLACED" || nextStatus === "ACCEPTED",
          isTerminal: isTerminalStatus(nextStatus),
          message: getStatusMessage(nextStatus)
        };

        eventsToPublish.push({
          eventType: nextStatus === "DELIVERED" ? "order.delivered" : "order.status_changed",
          userId: order.userId,
          payload: ssePayload,
          genieUpdate: {
            type: "order_update",
            orderId: order.id,
            status: nextStatus,
            message: getStatusMessage(nextStatus),
            timestamp: transitionTime.toISOString()
          }
        });

        currentStatus = nextStatus;
        scheduledAt = nextScheduledAt;
        steps += 1;
      }
    }
  });

  // Publish events ONLY after successful transaction commit
  for (const evt of eventsToPublish) {
    orderEventBus.publish(evt);
  }

  return { transitionedCount: eventsToPublish.length };
}

let activeTimer: NodeJS.Timeout | null = null;
let tickInFlight = false;

export function startOrderSimulator(prisma: PrismaClient): void {
  const config = getSimulatorConfig();
  if (!config.enabled || activeTimer !== null) {
    return;
  }

  const executeTick = async () => {
    if (tickInFlight) return;
    tickInFlight = true;
    try {
      await runSimulatorTick(prisma, new Date(), config);
    } catch (err) {
      console.error("Order simulator tick error:", err);
    } finally {
      tickInFlight = false;
    }
  };

  // Run immediate catch-up tick on startup, then poll on interval
  void executeTick();
  activeTimer = setInterval(() => {
    void executeTick();
  }, config.pollIntervalMs);
  activeTimer.unref();
}

export function stopOrderSimulator(): void {
  if (activeTimer !== null) {
    clearInterval(activeTimer);
    activeTimer = null;
  }
}

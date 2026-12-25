import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PrismaClient } from "@prisma/client";
import {
  TrackOrderMcpInputSchema,
  TrackOrderMcpOutputSchema
} from "@twiggy-genie/shared";
import { getOrderDetails } from "../../modules/orders/order.service.js";
import { trackOrder } from "../../modules/orders/orderTracking.service.js";
import type { McpAuthContext } from "../context.js";
import { toMcpToolError } from "../errors.js";
import { toMcpToolSuccess } from "../serializers.js";

export function registerTrackOrderTool(
  server: McpServer,
  prisma: PrismaClient,
  auth: McpAuthContext,
  clock: () => Date
): void {
  server.registerTool(
    "track_order",
    {
      description:
        "Retrieve live simulated order status, progress percentage, remaining delivery time, cancellation eligibility, and chronological status history for an order owned by the authenticated user.",
      inputSchema: TrackOrderMcpInputSchema,
      outputSchema: TrackOrderMcpOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false
      }
    },
    async (args) => {
      try {
        const input = TrackOrderMcpInputSchema.parse(args ?? {});
        const now = clock();
        const [tracking, details] = await Promise.all([
          trackOrder(prisma, auth.userId, input.order_id, now),
          getOrderDetails(prisma, auth.userId, input.order_id)
        ]);

        const text = `Order ${tracking.orderId} (${tracking.restaurant.name}): ${tracking.status} (${tracking.progressPercentage}%). Remaining simulated time: ${tracking.remainingSeconds}s. Can cancel: ${tracking.canCancel ? "Yes" : "No"}.`;

        return toMcpToolSuccess(text, {
          success: true,
          order_id: tracking.orderId,
          status: tracking.status,
          status_version: tracking.statusVersion,
          restaurant: {
            restaurant_id: tracking.restaurant.id,
            name: tracking.restaurant.name,
            cuisine: tracking.restaurant.cuisine,
            city: tracking.restaurant.city
          },
          item_summary: details.itemSummary,
          total_amount_paise: details.pricing.totalAmountPaise,
          placed_at: tracking.placedAt,
          estimated_delivery_minutes: tracking.estimatedDeliveryMinutes,
          estimated_delivery_at: tracking.estimatedDeliveryAt,
          simulated_delivery_at: tracking.simulatedDeliveryAt,
          simulation_mode: tracking.simulationMode,
          remaining_seconds: tracking.remainingSeconds,
          progress_percentage: tracking.progressPercentage,
          can_cancel: tracking.canCancel,
          cancellation_reason: tracking.cancellationReason,
          order_cancellation_reason: tracking.orderCancellationReason,
          is_terminal: tracking.isTerminal,
          timeline: tracking.timeline.map((t) => ({
            event_sequence: t.eventSequence,
            previous_status: t.previousStatus,
            status: t.status,
            timestamp: t.timestamp,
            notes: t.notes,
            source: t.source
          }))
        });
      } catch (err) {
        return toMcpToolError(err);
      }
    }
  );
}

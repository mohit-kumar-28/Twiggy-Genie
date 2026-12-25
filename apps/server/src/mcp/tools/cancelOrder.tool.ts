import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PrismaClient } from "@prisma/client";
import {
  CancelOrderMcpInputSchema,
  CancelOrderMcpOutputSchema
} from "@twiggy-genie/shared";
import { cancelOrder } from "../../modules/orders/orderTracking.service.js";
import type { McpAuthContext } from "../context.js";
import { toMcpToolError } from "../errors.js";
import { toMcpToolSuccess } from "../serializers.js";

export function registerCancelOrderTool(
  server: McpServer,
  prisma: PrismaClient,
  auth: McpAuthContext,
  clock: () => Date
): void {
  server.registerTool(
    "cancel_order",
    {
      description:
        "Cancel an eligible order (PLACED or ACCEPTED only) at the user's explicit request. Cancellation is consequential and cannot be undone; orders already in PREPARING or later cannot be cancelled.",
      inputSchema: CancelOrderMcpInputSchema,
      outputSchema: CancelOrderMcpOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false
      }
    },
    async (args) => {
      try {
        const input = CancelOrderMcpInputSchema.parse(args ?? {});
        const updated = await cancelOrder(
          prisma,
          auth.userId,
          input.order_id,
          input.reason,
          clock()
        );
        const cancelEntry = updated.timeline.find((t) => t.status === "CANCELLED");
        const cancelledAt = cancelEntry?.timestamp ?? clock().toISOString();

        return toMcpToolSuccess(`Order ${updated.orderId} has been cancelled.`, {
          success: true,
          order_id: updated.orderId,
          status: "CANCELLED" as const,
          cancelled_at: cancelledAt,
          reason: updated.orderCancellationReason,
          message: "Your order has been cancelled."
        });
      } catch (err) {
        return toMcpToolError(err);
      }
    }
  );
}

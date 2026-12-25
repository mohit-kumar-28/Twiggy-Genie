import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PrismaClient } from "@prisma/client";
import {
  paiseToRupees,
  PlaceOrderMcpInputSchema,
  PlaceOrderMcpOutputSchema,
  PlaceOrderRequestSchema
} from "@twiggy-genie/shared";
import { placeOrder } from "../../modules/checkout/checkout.service.js";
import type { McpAuthContext } from "../context.js";
import { toMcpToolError } from "../errors.js";
import { toMcpToolSuccess } from "../serializers.js";

export function registerPlaceOrderTool(
  server: McpServer,
  prisma: PrismaClient,
  auth: McpAuthContext,
  clock: () => Date
): void {
  server.registerTool(
    "place_order",
    {
      description:
        "Place a food order using a valid, unexpired confirmation_id from preview_order. Call this tool ONLY after presenting the current order preview and obtaining explicit user approval. Orders above ₹2,000 return ADDITIONAL_CONFIRMATION_REQUIRED and require a second explicit user confirmation with additional_confirmation_id.",
      inputSchema: PlaceOrderMcpInputSchema,
      outputSchema: PlaceOrderMcpOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false
      }
    },
    async (args) => {
      try {
        const input = PlaceOrderMcpInputSchema.parse(args ?? {});
        const req = PlaceOrderRequestSchema.parse({
          confirmationId: input.confirmation_id,
          additionalConfirmationId: input.additional_confirmation_id
        });
        const order = await placeOrder(prisma, auth.userId, req, clock());
        const totalRupees = paiseToRupees(order.pricing.totalAmountPaise);

        const text = `Order ${order.orderId} placed at ${order.restaurant.name} for ₹${totalRupees.toFixed(2)}. Estimated delivery: ${order.estimatedDeliveryMinutes} minutes.`;

        return toMcpToolSuccess(text, {
          success: true,
          order_id: order.orderId,
          status: "PLACED" as const,
          restaurant: {
            restaurant_id: order.restaurant.id,
            name: order.restaurant.name,
            city: order.restaurant.city ?? ""
          },
          items: order.items.map((i) => ({
            dish_id: i.dishId,
            name: i.name,
            quantity: i.quantity,
            unit_price_paise: i.unitPricePaise,
            line_total_paise: i.lineTotalPaise
          })),
          total_amount_paise: order.pricing.totalAmountPaise,
          total_amount_rupees: totalRupees,
          estimated_delivery_minutes: order.estimatedDeliveryMinutes,
          placed_at: order.placedAt
        });
      } catch (err) {
        return toMcpToolError(err);
      }
    }
  );
}

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PrismaClient } from "@prisma/client";
import {
  OrderPreviewRequestSchema,
  paiseToRupees,
  PreviewOrderMcpInputSchema,
  PreviewOrderMcpOutputSchema
} from "@twiggy-genie/shared";
import { previewOrder } from "../../modules/checkout/checkout.service.js";
import type { McpAuthContext } from "../context.js";
import { toMcpToolError } from "../errors.js";
import { toMcpToolSuccess } from "../serializers.js";

export function registerPreviewOrderTool(
  server: McpServer,
  prisma: PrismaClient,
  auth: McpAuthContext,
  clock: () => Date
): void {
  server.registerTool(
    "preview_order",
    {
      description:
        "Generate an authoritative order preview and single-use confirmation_id for the authenticated user's cart. Does not place an order or clear the cart. Present the preview details to the user and obtain explicit approval before calling place_order.",
      inputSchema: PreviewOrderMcpInputSchema,
      outputSchema: PreviewOrderMcpOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false
      }
    },
    async (args) => {
      try {
        const input = PreviewOrderMcpInputSchema.parse(args ?? {});
        const req = OrderPreviewRequestSchema.parse({
          cartVersion: input.cart_version,
          addressId: input.address_id
        });
        const preview = await previewOrder(prisma, auth.userId, req, clock());
        const totalRupees = paiseToRupees(preview.pricing.totalAmountPaise);
        const itemListText = preview.items
          .map((i) => `${i.quantity}x ${i.name} (₹${paiseToRupees(i.lineTotalPaise).toFixed(2)})`)
          .join(", ");

        const text = [
          `Order Preview for ${preview.restaurant.name}:`,
          `Items: ${itemListText}.`,
          `Total Payable: ₹${totalRupees.toFixed(2)} | ETA: ${preview.delivery.estimatedDeliveryMinutes} min | Delivery: ${preview.delivery.label} (${preview.delivery.city}).`,
          `Expires at: ${preview.expiresAt}.`,
          preview.requiresAdditionalConfirmation
            ? "Note: Order exceeds ₹2,000 and will require an additional confirmation step."
            : "Please obtain explicit user approval before calling place_order with confirmation_id."
        ].join(" ");

        return toMcpToolSuccess(text, {
          success: true,
          confirmation_id: preview.confirmationId,
          expires_at: preview.expiresAt,
          cart_version: preview.cartVersion,
          restaurant: {
            restaurant_id: preview.restaurant.id,
            name: preview.restaurant.name,
            cuisine: preview.restaurant.cuisine,
            city: preview.restaurant.city
          },
          items: preview.items.map((i) => ({
            dish_id: i.dishId,
            name: i.name,
            quantity: i.quantity,
            unit_price_paise: i.unitPricePaise,
            line_total_paise: i.lineTotalPaise
          })),
          pricing: {
            subtotal_paise: preview.pricing.subtotalPaise,
            delivery_fee_paise: preview.pricing.deliveryFeePaise,
            packaging_fee_paise: preview.pricing.packagingFeePaise,
            tax_paise: preview.pricing.taxPaise,
            discount_paise: preview.pricing.discountPaise,
            total_amount_paise: preview.pricing.totalAmountPaise,
            total_amount_rupees: totalRupees
          },
          estimated_delivery_minutes: preview.delivery.estimatedDeliveryMinutes,
          delivery_location: {
            city: preview.delivery.city,
            label: preview.delivery.label,
            is_approximate: preview.delivery.isApproximate
          },
          requires_additional_confirmation: preview.requiresAdditionalConfirmation,
          status: "AWAITING_CONFIRMATION" as const
        });
      } catch (err) {
        return toMcpToolError(err);
      }
    }
  );
}

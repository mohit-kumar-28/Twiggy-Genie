import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PrismaClient } from "@prisma/client";
import { CartMcpOutputSchema, ViewCartMcpInputSchema } from "@twiggy-genie/shared";
import { getActiveCart } from "../../modules/cart/cart.service.js";
import type { McpAuthContext } from "../context.js";
import { toMcpToolError } from "../errors.js";
import { serializeCartForMcp, toMcpToolSuccess } from "../serializers.js";

export function registerViewCartTool(
  server: McpServer,
  prisma: PrismaClient,
  auth: McpAuthContext,
  clock: () => Date
): void {
  server.registerTool(
    "view_cart",
    {
      description:
        "Retrieve the authenticated user's current active cart with authoritative prices, fees, effective budget, remaining budget, estimated delivery time, and validation warnings.",
      inputSchema: ViewCartMcpInputSchema,
      outputSchema: CartMcpOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false
      }
    },
    async (args) => {
      try {
        ViewCartMcpInputSchema.parse(args ?? {});
        const cart = await getActiveCart(prisma, auth.userId, clock());
        const serialized = serializeCartForMcp(cart);

        const text =
          serialized.item_count === 0
            ? "Your cart is currently empty."
            : `Cart from ${serialized.restaurant?.name ?? "Restaurant"}: ${serialized.item_count} item(s), total ₹${serialized.pricing.total_amount_rupees.toFixed(2)}.`;

        return toMcpToolSuccess(text, {
          success: true,
          cart: serialized
        });
      } catch (err) {
        return toMcpToolError(err);
      }
    }
  );
}

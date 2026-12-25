import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PrismaClient } from "@prisma/client";
import type { McpAuthContext } from "./context.js";
import { registerAddToCartTool } from "./tools/addToCart.tool.js";
import { registerCancelOrderTool } from "./tools/cancelOrder.tool.js";
import { registerContextMcpTools } from "./tools/getContextualRecommendations.tool.js";
import { registerGetMenuTool } from "./tools/getMenu.tool.js";
import { registerPreferenceMcpTools } from "./tools/getPreferences.tool.js";
import { registerPlaceOrderTool } from "./tools/placeOrder.tool.js";
import { registerPreviewOrderTool } from "./tools/previewOrder.tool.js";
import { registerSearchRestaurantsTool } from "./tools/searchRestaurants.tool.js";
import { registerTrackOrderTool } from "./tools/trackOrder.tool.js";
import { registerViewCartTool } from "./tools/viewCart.tool.js";

/**
 * Registers all eight mandatory Twiggy Genie commerce tools bound strictly
 * to the authenticated request context (never global mutable user state).
 */
export function registerAllMcpTools(
  server: McpServer,
  prisma: PrismaClient,
  auth: McpAuthContext,
  clock: () => Date
): void {
  registerSearchRestaurantsTool(server, prisma, auth, clock);
  registerGetMenuTool(server, prisma, auth, clock);
  registerAddToCartTool(server, prisma, auth, clock);
  registerViewCartTool(server, prisma, auth, clock);
  registerPreviewOrderTool(server, prisma, auth, clock);
  registerPlaceOrderTool(server, prisma, auth, clock);
  registerTrackOrderTool(server, prisma, auth, clock);
  registerCancelOrderTool(server, prisma, auth, clock);
  registerPreferenceMcpTools(server, prisma, auth, clock);
  registerContextMcpTools(server, prisma, auth, clock);
}

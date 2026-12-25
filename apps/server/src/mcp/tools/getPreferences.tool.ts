import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import {
  getUserPreferenceSummary,
  getUsualOrder
} from "../../modules/preferences/preferenceMemory.service.js";
import type { McpAuthContext } from "../context.js";

export function registerPreferenceMcpTools(
  server: McpServer,
  prisma: PrismaClient,
  auth: McpAuthContext,
  clock: () => Date
): void {
  server.registerTool(
    "get_preferences",
    {
      title: "Get Preference Summary",
      description:
        "Retrieve the authenticated user's delivered-order preference memory, frequent dishes, favorite dishes/restaurants, and last delivered order.",
      inputSchema: z.object({}).strict(),
      outputSchema: z.object({ success: z.boolean(), summary: z.unknown() })
    },
    async () => {
      const summary = await getUserPreferenceSummary(prisma, auth.userId, clock);
      return {
        content: [
          {
            type: "text",
            text: summary.memoryEnabled
              ? `Delivered orders: ${summary.deliveredOrderCount}. Frequent dishes: ${summary.frequentDishes.slice(0, 3).map((d) => d.dishName).join(", ") || "none"}.`
              : "Preference memory is disabled."
          }
        ],
        structuredContent: { success: true, summary }
      };
    }
  );

  server.registerTool(
    "get_usual_order",
    {
      title: "Get Usual Order",
      description:
        "Identify the authenticated user's usual repeated dish (>= 2 delivered orders), optionally scoped to a restaurant_id.",
      inputSchema: z
        .object({
          restaurant_id: z.string().trim().min(1).max(64).optional()
        })
        .strict(),
      outputSchema: z.object({ success: z.boolean(), usual: z.unknown() })
    },
    async ({ restaurant_id }) => {
      const usual = await getUsualOrder(prisma, auth.userId, restaurant_id, clock);
      return {
        content: [{ type: "text", text: usual.message }],
        structuredContent: { success: true, usual }
      };
    }
  );
}

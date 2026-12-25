import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { getContextualRecommendations } from "../../modules/context/contextualRecommendations.service.js";
import type { McpAuthContext } from "../context.js";

export function registerContextMcpTools(
  server: McpServer,
  prisma: PrismaClient,
  auth: McpAuthContext,
  clock: () => Date
): void {
  server.registerTool(
    "get_contextual_recommendations",
    {
      title: "Get Time & Weather Contextual Recommendations",
      description:
        "Retrieve eligible catalogue recommendations ranked by IST meal period and verified city-level weather.",
      inputSchema: z
        .object({
          max_price: z.number().finite().positive().max(100000).optional(),
          limit: z.number().int().min(1).max(20).optional()
        })
        .strict(),
      outputSchema: z.object({
        success: z.boolean(),
        city: z.string(),
        mealPeriod: z.string(),
        mealLabel: z.string(),
        weatherAvailable: z.boolean(),
        weather: z.unknown(),
        recommendations: z.array(z.unknown())
      })
    },
    async ({ max_price, limit }) => {
      const data = await getContextualRecommendations(
        prisma,
        auth.userId,
        { maxPriceRupees: max_price, limit },
        clock
      );
      return {
        content: [
          {
            type: "text",
            text: `${data.mealLabel} recommendations in ${data.city}${data.weather ? ` (${data.weather.temperatureC}°C, ${data.weather.condition})` : ""}: ${data.recommendations.slice(0, 3).map((r) => r.dishName).join(", ") || "none"}.`
          }
        ],
        structuredContent: { success: true, ...data }
      };
    }
  );
}

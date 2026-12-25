import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PrismaClient } from "@prisma/client";
import {
  GetMenuMcpInputSchema,
  GetMenuMcpOutputSchema,
  RestaurantMenuQuerySchema
} from "@twiggy-genie/shared";
import { getRestaurantMenu } from "../../modules/discovery/discovery.service.js";
import type { McpAuthContext } from "../context.js";
import { toMcpToolError } from "../errors.js";
import { serializeDishForMcp, toMcpToolSuccess } from "../serializers.js";

function mapSortBy(sortBy?: string): { sortBy?: "relevance" | "rating" | "price" | "deliveryTime" | "distance"; sortOrder?: "asc" | "desc" } {
  if (!sortBy) return {};
  if (sortBy === "price_asc") return { sortBy: "price", sortOrder: "asc" };
  if (sortBy === "price_desc") return { sortBy: "price", sortOrder: "desc" };
  if (sortBy === "eta") return { sortBy: "deliveryTime", sortOrder: "asc" };
  if (sortBy === "distance") return { sortBy: "distance", sortOrder: "asc" };
  if (sortBy === "rating") return { sortBy: "rating", sortOrder: "desc" };
  return { sortBy: "relevance" };
}

export function registerGetMenuTool(
  server: McpServer,
  prisma: PrismaClient,
  auth: McpAuthContext,
  clock: () => Date
): void {
  server.registerTool(
    "get_menu",
    {
      description:
        "Retrieve the current menu for a specific restaurant with dietary compatibility, allergen exclusions, spice levels, prices, availability, and delivery ETA for the authenticated user.",
      inputSchema: GetMenuMcpInputSchema,
      outputSchema: GetMenuMcpOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false
      }
    },
    async (args) => {
      try {
        const input = GetMenuMcpInputSchema.parse(args ?? {});
        const sort = mapSortBy(input.sort_by);
        const query = RestaurantMenuQuerySchema.parse({
          query: input.query,
          category: input.category,
          diet: input.diet,
          vegOnly: input.veg_only,
          jainFriendly: input.jain_friendly,
          excludeAllergens: input.exclude_allergens?.join(","),
          minPrice: input.min_price,
          maxPrice: input.max_price,
          maxPriceInclusive: input.max_price_inclusive,
          minSpice: input.min_spice,
          maxSpice: input.max_spice,
          maxEta: input.max_eta_minutes,
          availableOnly: input.available_only,
          sortBy: sort.sortBy,
          sortOrder: sort.sortOrder,
          page: input.page ?? 1,
          limit: input.limit ?? 20,
          addressId: input.address_id
        });

        const result = await getRestaurantMenu(
          prisma,
          auth.userId,
          input.restaurant_id,
          query,
          clock()
        );

        const dishes = result.dishes.map(serializeDishForMcp);
        const text = `${result.restaurant.name} (${result.restaurant.isOpen ? "Open" : "Closed"}): ${result.pagination.total} matching dish(es), showing ${dishes.length}.`;

        return toMcpToolSuccess(text, {
          success: true,
          restaurant: {
            restaurant_id: result.restaurant.id,
            name: result.restaurant.name,
            city: result.restaurant.city,
            cuisine: result.restaurant.cuisine,
            rating: result.restaurant.rating,
            is_open: result.restaurant.isOpen,
            open_hours: result.restaurant.openHours,
            closing_hours: result.restaurant.closingHours,
            is_overnight: result.restaurant.isOvernight,
            distance_km: result.restaurant.distanceKm
          },
          dishes,
          pagination: {
            page: result.pagination.page,
            limit: result.pagination.limit,
            total: result.pagination.total,
            total_pages: result.pagination.totalPages
          }
        });
      } catch (err) {
        return toMcpToolError(err);
      }
    }
  );
}

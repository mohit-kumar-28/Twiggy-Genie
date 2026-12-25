import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PrismaClient } from "@prisma/client";
import {
  RestaurantDiscoveryQuerySchema,
  SearchRestaurantsMcpInputSchema,
  SearchRestaurantsMcpOutputSchema
} from "@twiggy-genie/shared";
import { discoverRestaurants } from "../../modules/discovery/discovery.service.js";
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

export function registerSearchRestaurantsTool(
  server: McpServer,
  prisma: PrismaClient,
  auth: McpAuthContext,
  clock: () => Date
): void {
  server.registerTool(
    "search_restaurants",
    {
      description:
        "Find restaurants and dishes that satisfy the authenticated user's dietary restrictions, allergen exclusions, budget, delivery location and optional search filters. Returns eligible matches with current prices and estimated delivery times.",
      inputSchema: SearchRestaurantsMcpInputSchema,
      outputSchema: SearchRestaurantsMcpOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false
      }
    },
    async (args) => {
      try {
        const input = SearchRestaurantsMcpInputSchema.parse(args ?? {});
        const sort = mapSortBy(input.sort_by);
        const query = RestaurantDiscoveryQuerySchema.parse({
          query: input.query,
          city: input.city,
          cuisine: input.cuisine,
          diet: input.diet,
          vegOnly: input.veg_only,
          jainFriendly: input.jain_friendly,
          excludeAllergens: input.exclude_allergens?.join(","),
          minPrice: input.min_price,
          maxPrice: input.max_price,
          maxPriceInclusive: input.max_price_inclusive,
          maxBudget: input.budget,
          minRating: input.min_rating,
          minSpice: input.min_spice,
          maxSpice: input.max_spice,
          maxEta: input.max_eta_minutes,
          maxDistanceKm: input.max_distance_km,
          openOnly: input.open_only,
          sortBy: sort.sortBy,
          sortOrder: sort.sortOrder,
          page: input.page ?? 1,
          limit: input.limit ?? 10,
          addressId: input.address_id
        });

        const result = await discoverRestaurants(prisma, auth.userId, query, clock());
        const restaurants = result.restaurants.map((r) => ({
          restaurant_id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          rating: r.rating,
          is_open: r.isOpen,
          distance_km: r.distanceKm,
          estimated_delivery_minutes: r.estimatedDeliveryMinutes,
          minimum_price_paise: r.minimumPrice !== null ? Math.round(r.minimumPrice * 100) : null,
          matching_dish_count: r.matchingDishCount,
          matching_dishes: r.matchingDishes.slice(0, 3).map(serializeDishForMcp)
        }));

        const text =
          restaurants.length === 0
            ? `No matching eligible restaurants found in ${result.deliveryContext.city}.`
            : `Found ${result.pagination.total} eligible restaurant(s) in ${result.deliveryContext.city} (showing ${restaurants.length}).`;

        return toMcpToolSuccess(text, {
          success: true,
          city: result.deliveryContext.city,
          restaurants,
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

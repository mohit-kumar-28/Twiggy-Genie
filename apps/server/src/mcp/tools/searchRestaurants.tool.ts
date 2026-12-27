import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PrismaClient } from "@prisma/client";
import {
  paiseToRupees,
  RestaurantDiscoveryQuerySchema,
  SearchRestaurantsMcpInputSchema,
  SearchRestaurantsMcpOutputSchema,
  type City,
  type Diet
} from "@twiggy-genie/shared";
import { discoverRestaurants } from "../../modules/discovery/discovery.service.js";
import {
  getAuthoritativeRecommendations,
  type RecommendationSortMode
} from "../../modules/discovery/recommendation.service.js";
import type { McpAuthContext } from "../context.js";
import { toMcpToolError } from "../errors.js";
import { serializeDishForMcp, toMcpToolSuccess } from "../serializers.js";

function mapDiscoverySort(sortBy?: string): {
  sortBy?: "relevance" | "rating" | "price" | "deliveryTime" | "distance" | "spiceLevel";
  sortOrder?: "asc" | "desc";
} {
  if (!sortBy) return {};
  if (sortBy === "price_asc") return { sortBy: "price", sortOrder: "asc" };
  if (sortBy === "price_desc") return { sortBy: "price", sortOrder: "desc" };
  if (sortBy === "eta") return { sortBy: "deliveryTime", sortOrder: "asc" };
  if (sortBy === "distance") return { sortBy: "distance", sortOrder: "asc" };
  if (sortBy === "rating") return { sortBy: "rating", sortOrder: "desc" };
  if (sortBy === "less_spicy") return { sortBy: "spiceLevel", sortOrder: "asc" };
  if (sortBy === "most_spicy") return { sortBy: "spiceLevel", sortOrder: "desc" };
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
        "Find currently open restaurants and eligible dishes that satisfy the authenticated user's dietary restrictions, allergen exclusions, budget, delivery location and optional search filters.",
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
        const now = clock();
        const openOnly = input.open_only ?? true;
        const sort = mapDiscoverySort(input.sort_by);

        const recResult = await getAuthoritativeRecommendations(prisma, auth.userId, {
          query: input.query,
          city: input.city as City | undefined,
          cuisine: input.cuisine,
          diet: input.diet as Diet | undefined,
          vegOnly: input.veg_only,
          jainFriendly: input.jain_friendly,
          excludeAllergens: input.exclude_allergens,
          maxBudgetRupees: input.budget,
          maxPriceRupees: input.max_price,
          maxPriceInclusive: input.max_price_inclusive,
          minRating: input.min_rating,
          minSpice: input.min_spice,
          maxSpice: input.max_spice,
          maxEtaMinutes: input.max_eta_minutes,
          maxDistanceKm: input.max_distance_km,
          openOnly,
          sortBy: (input.sort_by as RecommendationSortMode | undefined) ?? "relevance",
          limit: Math.min(10, input.limit ?? 6),
          addressId: input.address_id,
          now
        });

        const query = RestaurantDiscoveryQuerySchema.parse({
          query: input.query,
          city: input.city,
          cuisine: input.cuisine,
          diet: recResult.appliedConstraints.diet,
          vegOnly: input.veg_only,
          jainFriendly: input.jain_friendly,
          excludeAllergens: recResult.appliedConstraints.excludeAllergens.join(","),
          minPrice: input.min_price,
          maxPrice:
            recResult.appliedConstraints.budgetPaise !== null
              ? paiseToRupees(recResult.appliedConstraints.budgetPaise)
              : undefined,
          maxPriceInclusive: recResult.appliedConstraints.budgetInclusive,
          minRating: input.min_rating,
          minSpice: recResult.appliedConstraints.minSpice,
          maxSpice: recResult.appliedConstraints.maxSpice,
          maxEta: recResult.appliedConstraints.maxEtaMinutes,
          maxDistanceKm: input.max_distance_km,
          openOnly,
          sortBy: sort.sortBy,
          sortOrder: sort.sortOrder,
          page: input.page ?? 1,
          limit: input.limit ?? 10,
          addressId: input.address_id
        });

        const result = await discoverRestaurants(prisma, auth.userId, query, now);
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

        const eligible_dishes = recResult.recommendations.map((d) => ({
          dish_id: d.dishId,
          dish_name: d.dishName,
          restaurant_id: d.restaurantId,
          restaurant_name: d.restaurantName,
          cuisine: d.cuisine,
          price_paise: d.pricePaise,
          estimated_total_paise: d.estimatedTotalPaise,
          rating: d.rating,
          veg_type: d.vegType,
          jain_friendly: d.jainFriendly,
          spice_level: d.spiceLevel,
          allergens: d.allergens,
          prep_minutes: d.prepMinutes,
          delivery_eta_minutes: d.deliveryEtaMinutes,
          is_available: d.isAvailable,
          is_open: d.isOpen,
          can_order_now: d.canOrderNow,
          eligibility_status: d.eligibilityStatus
        }));

        const text =
          eligible_dishes.length === 0
            ? `No matching eligible dishes found in ${recResult.city}${recResult.noResultReason ? ` (${recResult.noResultReason})` : ""}.`
            : `Found ${recResult.eligibleDishCount} eligible dish(es) across ${recResult.matchingRestaurantCount} open restaurant(s) in ${recResult.city}.`;

        return toMcpToolSuccess(text, {
          success: true,
          city: recResult.city,
          matching_restaurant_count: recResult.matchingRestaurantCount,
          eligible_dish_count: recResult.eligibleDishCount,
          no_result_reason: recResult.noResultReason,
          applied_constraints: {
            diet: recResult.appliedConstraints.diet,
            exclude_allergens: recResult.appliedConstraints.excludeAllergens,
            budget_paise: recResult.appliedConstraints.budgetPaise,
            budget_inclusive: recResult.appliedConstraints.budgetInclusive,
            budget_clamped_to_profile: recResult.appliedConstraints.budgetWasClampedToProfile,
            ...(recResult.appliedConstraints.maxEtaMinutes !== undefined
              ? { max_eta_minutes: recResult.appliedConstraints.maxEtaMinutes }
              : {}),
            ...(recResult.appliedConstraints.minSpice !== undefined
              ? { min_spice: recResult.appliedConstraints.minSpice }
              : {}),
            ...(recResult.appliedConstraints.maxSpice !== undefined
              ? { max_spice: recResult.appliedConstraints.maxSpice }
              : {}),
            open_only: openOnly
          },
          eligible_dishes,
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

import type { PrismaClient } from "@prisma/client";
import type {
  PrepareReorderRequest,
  UpdatePreferenceSettingsRequest
} from "@twiggy-genie/shared";
import { AppError, ConflictError, NotFoundError } from "../../utils/errors.js";
import { evaluateRestaurantAvailability } from "../availability/restaurantHours.service.js";
import { addItemToCart } from "../cart/cart.service.js";
import { evaluateDishEligibility } from "../discovery/eligibility.service.js";

export interface FrequentDishSummary {
  dishId: string;
  dishName: string;
  restaurantId: string;
  restaurantName: string;
  cuisine: string;
  orderCount: number;
  totalQuantity: number;
  lastOrderedAt: string;
  currentPricePaise: number;
  isCurrentlyEligible: boolean;
  ineligibilityReason: string | null;
  score: number;
}

export interface FrequentRestaurantSummary {
  restaurantId: string;
  restaurantName: string;
  cuisine: string;
  city: string;
  orderCount: number;
  lastOrderedAt: string;
}

export interface UsualOrderResult {
  found: boolean;
  ambiguous: boolean;
  message: string;
  candidates: Array<{
    dishId: string;
    dishName: string;
    restaurantId: string;
    restaurantName: string;
    typicalQuantity: number;
    orderCount: number;
    currentPricePaise: number;
    isEligible: boolean;
    ineligibilityReason: string | null;
  }>;
}

export async function getOrCreatePreferenceSettings(prisma: PrismaClient, userId: string) {
  return prisma.userPreferenceSettings.upsert({
    where: { userId },
    update: {},
    create: { userId }
  });
}

export async function updatePreferenceSettings(
  prisma: PrismaClient,
  userId: string,
  input: UpdatePreferenceSettingsRequest
) {
  return prisma.userPreferenceSettings.upsert({
    where: { userId },
    update: input,
    create: { userId, ...input }
  });
}

export async function resetPreferenceMemory(
  prisma: PrismaClient,
  userId: string,
  clock: () => Date = () => new Date()
) {
  const now = clock();
  return prisma.userPreferenceSettings.upsert({
    where: { userId },
    update: { memoryResetAt: now },
    create: { userId, memoryResetAt: now }
  });
}

export async function listFavorites(prisma: PrismaClient, userId: string) {
  const [dishes, restaurants] = await Promise.all([
    prisma.favoriteDish.findMany({
      where: { userId },
      include: { dish: { include: { restaurant: true } } },
      orderBy: { createdAt: "desc" }
    }),
    prisma.favoriteRestaurant.findMany({
      where: { userId },
      include: { restaurant: true },
      orderBy: { createdAt: "desc" }
    })
  ]);

  return {
    dishes: dishes.map((f) => ({
      dishId: f.dishId,
      name: f.dish.name,
      restaurantId: f.dish.restaurantId,
      restaurantName: f.dish.restaurant.name,
      pricePaise: f.dish.pricePaise,
      vegType: f.dish.vegType,
      jainFriendly: f.dish.jainFriendly,
      isAvailable: f.dish.isAvailable,
      createdAt: f.createdAt.toISOString()
    })),
    restaurants: restaurants.map((f) => ({
      restaurantId: f.restaurantId,
      name: f.restaurant.name,
      city: f.restaurant.city,
      cuisine: f.restaurant.cuisine,
      rating: f.restaurant.rating,
      createdAt: f.createdAt.toISOString()
    }))
  };
}

export async function addFavoriteDish(prisma: PrismaClient, userId: string, dishId: string) {
  const dish = await prisma.dish.findUnique({ where: { id: dishId } });
  if (!dish) throw new NotFoundError("DISH_NOT_FOUND", `Dish '${dishId}' was not found.`);
  return prisma.favoriteDish.upsert({
    where: { userId_dishId: { userId, dishId } },
    update: {},
    create: { userId, dishId }
  });
}

export async function removeFavoriteDish(prisma: PrismaClient, userId: string, dishId: string) {
  await prisma.favoriteDish.deleteMany({ where: { userId, dishId } });
}

export async function addFavoriteRestaurant(
  prisma: PrismaClient,
  userId: string,
  restaurantId: string
) {
  const rest = await prisma.restaurant.findUnique({ where: { id: restaurantId } });
  if (!rest) {
    throw new NotFoundError("RESTAURANT_NOT_FOUND", `Restaurant '${restaurantId}' was not found.`);
  }
  return prisma.favoriteRestaurant.upsert({
    where: { userId_restaurantId: { userId, restaurantId } },
    update: {},
    create: { userId, restaurantId }
  });
}

export async function removeFavoriteRestaurant(
  prisma: PrismaClient,
  userId: string,
  restaurantId: string
) {
  await prisma.favoriteRestaurant.deleteMany({ where: { userId, restaurantId } });
}

/**
 * Computes deterministic, database-backed preference memory strictly from
 * DELIVERED personal orders (excluding CANCELLED, unconfirmed, abandoned carts,
 * group orders, and orders before memoryResetAt).
 */
export async function getUserPreferenceSummary(
  prisma: PrismaClient,
  userId: string,
  clock: () => Date = () => new Date()
) {
  const now = clock();
  const [settings, profile, favorites] = await Promise.all([
    getOrCreatePreferenceSettings(prisma, userId),
    prisma.userProfile.findUnique({ where: { userId } }),
    listFavorites(prisma, userId)
  ]);

  if (!settings.memoryEnabled) {
    return {
      memoryEnabled: false,
      personalizationEnabled: settings.personalizationEnabled,
      deliveredOrderCount: 0,
      frequentDishes: [] as FrequentDishSummary[],
      frequentRestaurants: [] as FrequentRestaurantSummary[],
      preferredCuisines: [] as Array<{ cuisine: string; orderCount: number }>,
      typicalSpiceLevel: null as number | null,
      typicalSpendingRangePaise: null as { min: number; avg: number; max: number } | null,
      lastDeliveredOrder: null,
      favorites
    };
  }

  const orders = await prisma.order.findMany({
    where: {
      userId,
      status: "DELIVERED",
      isGroupOrder: false,
      ...(settings.memoryResetAt ? { deliveredAt: { gte: settings.memoryResetAt } } : {})
    },
    include: {
      restaurant: true,
      items: { include: { dish: true } }
    },
    orderBy: { deliveredAt: "desc" }
  });

  const favDishSet = new Set(favorites.dishes.map((d) => d.dishId));
  const dishStats = new Map<
    string,
    {
      dish: (typeof orders)[number]["items"][number]["dish"];
      restaurant: (typeof orders)[number]["restaurant"];
      orderCount: number;
      totalQuantity: number;
      lastOrderedAt: Date;
    }
  >();
  const restStats = new Map<
    string,
    { restaurant: (typeof orders)[number]["restaurant"]; orderCount: number; lastOrderedAt: Date }
  >();
  const cuisineCounts = new Map<string, number>();

  let spiceWeightedSum = 0;
  let spiceTotalQty = 0;
  const totals: number[] = [];

  for (const order of orders) {
    const orderDate = order.deliveredAt ?? order.placedAt;
    totals.push(order.totalAmountPaise);
    cuisineCounts.set(order.restaurant.cuisine, (cuisineCounts.get(order.restaurant.cuisine) ?? 0) + 1);

    const prevR = restStats.get(order.restaurantId);
    if (prevR) {
      prevR.orderCount += 1;
      if (orderDate > prevR.lastOrderedAt) prevR.lastOrderedAt = orderDate;
    } else {
      restStats.set(order.restaurantId, {
        restaurant: order.restaurant,
        orderCount: 1,
        lastOrderedAt: orderDate
      });
    }

    for (const item of order.items) {
      spiceWeightedSum += item.dish.spiceLevel * item.quantity;
      spiceTotalQty += item.quantity;

      const prevD = dishStats.get(item.dishId);
      if (prevD) {
        prevD.orderCount += 1;
        prevD.totalQuantity += item.quantity;
        if (orderDate > prevD.lastOrderedAt) prevD.lastOrderedAt = orderDate;
      } else {
        dishStats.set(item.dishId, {
          dish: item.dish,
          restaurant: order.restaurant,
          orderCount: 1,
          totalQuantity: item.quantity,
          lastOrderedAt: orderDate
        });
      }
    }
  }

  const maxFreq = Math.max(1, ...Array.from(dishStats.values()).map((d) => d.orderCount));
  const frequentDishes: FrequentDishSummary[] = Array.from(dishStats.values())
    .map((entry) => {
      const daysSince = Math.max(
        0,
        (now.getTime() - entry.lastOrderedAt.getTime()) / (1000 * 60 * 60 * 24)
      );
      const normFreq = entry.orderCount / maxFreq;
      const recencyScore = Math.max(0, 1 - daysSince / 60);
      const explicitFavScore = favDishSet.has(entry.dish.id) ? 0.5 : 0;
      const score = Number((normFreq * 0.5 + recencyScore * 0.3 + explicitFavScore * 0.2).toFixed(4));

      const restAvail = evaluateRestaurantAvailability(entry.restaurant, now);
      const elig = profile
        ? evaluateDishEligibility(
            entry.dish,
            entry.restaurant,
            {
              diet: profile.diet,
              allergens: profile.allergens as never[],
              defaultBudgetPaise: profile.defaultBudgetPaise,
              city: profile.city as never
            },
            {},
            {
              availability: restAvail,
              distanceKm: 2,
              estimatedDeliveryMinutes: 25
            }
          )
        : { eligible: entry.dish.isAvailable, reasons: [] as Array<{ code: string; message: string }> };

      const isCurrentlyEligible = elig.eligible && restAvail.isCurrentlyOpen;
      const ineligibilityReason = !restAvail.isCurrentlyOpen
        ? "Restaurant is currently closed"
        : elig.reasons[0]?.message ?? null;

      return {
        dishId: entry.dish.id,
        dishName: entry.dish.name,
        restaurantId: entry.restaurant.id,
        restaurantName: entry.restaurant.name,
        cuisine: entry.restaurant.cuisine,
        orderCount: entry.orderCount,
        totalQuantity: entry.totalQuantity,
        lastOrderedAt: entry.lastOrderedAt.toISOString(),
        currentPricePaise: entry.dish.pricePaise,
        isCurrentlyEligible,
        ineligibilityReason,
        score
      };
    })
    .sort((a, b) => b.score - a.score || b.orderCount - a.orderCount || b.lastOrderedAt.localeCompare(a.lastOrderedAt));

  const frequentRestaurants: FrequentRestaurantSummary[] = Array.from(restStats.values())
    .map((r) => ({
      restaurantId: r.restaurant.id,
      restaurantName: r.restaurant.name,
      cuisine: r.restaurant.cuisine,
      city: r.restaurant.city,
      orderCount: r.orderCount,
      lastOrderedAt: r.lastOrderedAt.toISOString()
    }))
    .sort((a, b) => b.orderCount - a.orderCount || b.lastOrderedAt.localeCompare(a.lastOrderedAt));

  const preferredCuisines = Array.from(cuisineCounts.entries())
    .map(([cuisine, orderCount]) => ({ cuisine, orderCount }))
    .sort((a, b) => b.orderCount - a.orderCount);

  const last = orders[0] ?? null;
  return {
    memoryEnabled: true,
    personalizationEnabled: settings.personalizationEnabled,
    deliveredOrderCount: orders.length,
    frequentDishes,
    frequentRestaurants,
    preferredCuisines,
    typicalSpiceLevel:
      spiceTotalQty > 0 ? Math.round((spiceWeightedSum / spiceTotalQty) * 10) / 10 : null,
    typicalSpendingRangePaise:
      totals.length > 0
        ? {
            min: Math.min(...totals),
            avg: Math.round(totals.reduce((s, v) => s + v, 0) / totals.length),
            max: Math.max(...totals)
          }
        : null,
    lastDeliveredOrder: last
      ? {
          orderId: last.id,
          restaurantId: last.restaurantId,
          restaurantName: last.restaurant.name,
          totalAmountPaise: last.totalAmountPaise,
          deliveredAt: (last.deliveredAt ?? last.placedAt).toISOString(),
          items: last.items.map((i) => ({
            dishId: i.dishId,
            dishName: i.dishName,
            quantity: i.quantity,
            historicalPricePaise: i.unitPricePaise,
            currentPricePaise: i.dish.pricePaise,
            priceChanged: i.unitPricePaise !== i.dish.pricePaise
          }))
        }
      : null,
    favorites
  };
}

/**
 * Identifies a user's usual order (requiring >= 2 delivered occurrences).
 */
export async function getUsualOrder(
  prisma: PrismaClient,
  userId: string,
  restaurantId?: string,
  clock: () => Date = () => new Date()
): Promise<UsualOrderResult> {
  const summary = await getUserPreferenceSummary(prisma, userId, clock);
  if (!summary.memoryEnabled) {
    return {
      found: false,
      ambiguous: false,
      message: "Preference memory is currently disabled in your settings.",
      candidates: []
    };
  }

  const scoped = restaurantId
    ? summary.frequentDishes.filter((d) => d.restaurantId === restaurantId)
    : summary.frequentDishes;

  const repeated = scoped.filter((d) => d.orderCount >= 2);
  if (repeated.length === 0) {
    return {
      found: false,
      ambiguous: false,
      message:
        "I don't have enough order history to identify your usual yet. Would you like to see your last delivered order?",
      candidates: []
    };
  }

  const top = repeated[0]!;
  const runnerUp = repeated[1];
  const ambiguous = Boolean(runnerUp && runnerUp.orderCount === top.orderCount);
  const candidates = (ambiguous ? [top, runnerUp!] : [top]).map((c) => ({
    dishId: c.dishId,
    dishName: c.dishName,
    restaurantId: c.restaurantId,
    restaurantName: c.restaurantName,
    typicalQuantity: Math.max(1, Math.round(c.totalQuantity / c.orderCount)),
    orderCount: c.orderCount,
    currentPricePaise: c.currentPricePaise,
    isEligible: c.isCurrentlyEligible,
    ineligibilityReason: c.ineligibilityReason
  }));

  const message = ambiguous
    ? `Did you mean your ${candidates[0]!.dishName} or your ${candidates[1]!.dishName}?`
    : `You've ordered ${top.dishName} from ${top.restaurantName} ${top.orderCount} times. Would you like to add it to your cart?`;

  return { found: true, ambiguous, message, candidates };
}

/**
 * Safely prepares a repeat order into the user's cart, revalidating current
 * prices, availability, diet, allergens, and budget. Never auto-places an order.
 */
export async function prepareSafeReorder(
  prisma: PrismaClient,
  userId: string,
  input: PrepareReorderRequest,
  clock: () => Date = () => new Date()
) {
  const summary = await getUserPreferenceSummary(prisma, userId, clock);
  if (!summary.memoryEnabled) {
    throw new AppError(400, "MEMORY_DISABLED", "Preference memory is disabled.");
  }

  const targetOrderId = input.orderId ?? summary.lastDeliveredOrder?.orderId;
  if (!targetOrderId) {
    throw new NotFoundError("NO_DELIVERED_ORDER", "No delivered order found to reorder.");
  }

  const order = await prisma.order.findFirst({
    where: { id: targetOrderId, userId, status: "DELIVERED", isGroupOrder: false },
    include: { items: { include: { dish: true } }, restaurant: true }
  });
  if (!order) {
    throw new NotFoundError("ORDER_NOT_FOUND", "Delivered order not found.");
  }

  const priceChanges: Array<{ dishName: string; oldPaise: number; newPaise: number }> = [];
  const unavailableItems: Array<{ dishId: string; dishName: string; reason: string }> = [];
  let cart: Awaited<ReturnType<typeof addItemToCart>> | null = null;

  for (const item of order.items) {
    if (item.unitPricePaise !== item.dish.pricePaise) {
      priceChanges.push({
        dishName: item.dishName,
        oldPaise: item.unitPricePaise,
        newPaise: item.dish.pricePaise
      });
    }
    try {
      cart = await addItemToCart(
        prisma,
        userId,
        {
          dishId: item.dishId,
          quantity: item.quantity,
          replaceCart: input.replaceCart ?? false
        },
        clock()
      );
    } catch (err) {
      if (err instanceof ConflictError && err.code === "CART_RESTAURANT_CONFLICT") {
        throw err;
      }
      unavailableItems.push({
        dishId: item.dishId,
        dishName: item.dishName,
        reason: err instanceof Error ? err.message : "Item unavailable"
      });
    }
  }

  if (!cart) {
    throw new AppError(
      409,
      "REORDER_UNAVAILABLE",
      "None of the items from that order are currently eligible to reorder.",
      { unavailableItems, priceChanges }
    );
  }

  return {
    cart,
    priceChanges,
    unavailableItems,
    requiresPreviewAndConfirmation: true
  };
}

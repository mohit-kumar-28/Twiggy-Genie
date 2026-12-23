import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";

export interface DatabaseStats {
  totalRestaurants: number;
  totalDishes: number;
  totalCities: number;
  restaurantsPerCity: Record<string, number>;
  dishesPerCity: Record<string, number>;
  vegDishCount: number;
  nonVegDishCount: number;
  eggDishCount: number;
  jainFriendlyDishCount: number;
  allergenDistribution: Record<string, number>;
  minDishPricePaise: number;
  maxDishPricePaise: number;
  minSpiceLevel: number;
  maxSpiceLevel: number;
  orphanDishCount: number;
  duplicateSourceIdCount: number;
}

/**
 * Computes dataset statistics directly from PostgreSQL records.
 */
export async function getDatabaseStats(prisma: PrismaClient): Promise<DatabaseStats> {
  const [restaurants, dishes, orphanRows, dupRestaurants, dupDishes] = await Promise.all([
    prisma.restaurant.findMany({ select: { id: true, city: true } }),
    prisma.dish.findMany({
      select: {
        id: true,
        restaurantId: true,
        vegType: true,
        jainFriendly: true,
        allergens: true,
        pricePaise: true,
        spiceLevel: true
      }
    }),
    prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*)::bigint AS count
      FROM dishes d
      LEFT JOIN restaurants r ON r.id = d.restaurant_id
      WHERE r.id IS NULL
    `,
    prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*)::bigint AS count FROM (
        SELECT id FROM restaurants GROUP BY id HAVING COUNT(*) > 1
      ) t
    `,
    prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*)::bigint AS count FROM (
        SELECT id FROM dishes GROUP BY id HAVING COUNT(*) > 1
      ) t
    `
  ]);

  const restaurantCityMap = new Map<string, string>();
  const restaurantsPerCity: Record<string, number> = {};
  for (const r of restaurants) {
    restaurantCityMap.set(r.id, r.city);
    restaurantsPerCity[r.city] = (restaurantsPerCity[r.city] ?? 0) + 1;
  }

  const dishesPerCity: Record<string, number> = {};
  const allergenDistribution: Record<string, number> = {};
  let vegDishCount = 0;
  let nonVegDishCount = 0;
  let eggDishCount = 0;
  let jainFriendlyDishCount = 0;
  let minDishPricePaise = dishes.length > 0 ? Infinity : 0;
  let maxDishPricePaise = dishes.length > 0 ? -Infinity : 0;
  let minSpiceLevel = dishes.length > 0 ? Infinity : 0;
  let maxSpiceLevel = dishes.length > 0 ? -Infinity : 0;

  for (const d of dishes) {
    const city = restaurantCityMap.get(d.restaurantId) ?? "Unknown";
    dishesPerCity[city] = (dishesPerCity[city] ?? 0) + 1;

    if (d.vegType === "veg") vegDishCount += 1;
    else if (d.vegType === "nonveg") nonVegDishCount += 1;
    else if (d.vegType === "egg") eggDishCount += 1;

    if (d.jainFriendly) jainFriendlyDishCount += 1;

    for (const allergen of d.allergens) {
      allergenDistribution[allergen] = (allergenDistribution[allergen] ?? 0) + 1;
    }

    if (d.pricePaise < minDishPricePaise) minDishPricePaise = d.pricePaise;
    if (d.pricePaise > maxDishPricePaise) maxDishPricePaise = d.pricePaise;
    if (d.spiceLevel < minSpiceLevel) minSpiceLevel = d.spiceLevel;
    if (d.spiceLevel > maxSpiceLevel) maxSpiceLevel = d.spiceLevel;
  }

  return {
    totalRestaurants: restaurants.length,
    totalDishes: dishes.length,
    totalCities: Object.keys(restaurantsPerCity).length,
    restaurantsPerCity,
    dishesPerCity,
    vegDishCount,
    nonVegDishCount,
    eggDishCount,
    jainFriendlyDishCount,
    allergenDistribution,
    minDishPricePaise,
    maxDishPricePaise,
    minSpiceLevel,
    maxSpiceLevel,
    orphanDishCount: Number(orphanRows[0]?.count ?? 0n),
    duplicateSourceIdCount:
      Number(dupRestaurants[0]?.count ?? 0n) + Number(dupDishes[0]?.count ?? 0n)
  };
}

async function main() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(__dirname, "../../../..");
  dotenv.config({ path: path.join(repoRoot, ".env") });

  const prisma = new PrismaClient();
  try {
    const stats = await getDatabaseStats(prisma);
    console.log("=== Twiggy Genie Database Verification ===");
    console.log(`Total restaurants:       ${stats.totalRestaurants}`);
    console.log(`Total dishes:            ${stats.totalDishes}`);
    console.log(`Total cities:            ${stats.totalCities}`);
    console.log("Restaurants per city:   ", stats.restaurantsPerCity);
    console.log("Dishes per city:        ", stats.dishesPerCity);
    console.log(`Vegetarian dishes:       ${stats.vegDishCount}`);
    console.log(`Non-vegetarian dishes:   ${stats.nonVegDishCount}`);
    console.log(`Egg dishes:              ${stats.eggDishCount}`);
    console.log(`Jain-friendly dishes:    ${stats.jainFriendlyDishCount}`);
    console.log("Allergen distribution:  ", stats.allergenDistribution);
    console.log(
      `Dish price (paise):      ${stats.minDishPricePaise} - ${stats.maxDishPricePaise} (₹${stats.minDishPricePaise / 100} - ₹${stats.maxDishPricePaise / 100})`
    );
    console.log(`Spice level range:       ${stats.minSpiceLevel} - ${stats.maxSpiceLevel}`);
    console.log(`Orphan dish count:       ${stats.orphanDishCount}`);
    console.log(`Duplicate source IDs:    ${stats.duplicateSourceIdCount}`);
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main().catch((err) => {
    console.error("Verify failed:", err);
    process.exit(1);
  });
}

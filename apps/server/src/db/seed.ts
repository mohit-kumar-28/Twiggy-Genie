import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";
import { DishSchema, RestaurantSchema } from "@twiggy-genie/shared";

export interface SeedSummary {
  restaurantsUpserted: number;
  dishesUpserted: number;
  citiesCount: number;
  overnightRestaurantsCount: number;
}

/**
 * Parses an open-hours window like "10:00-23:00" or "18:00-02:00".
 * Returns closing time and whether the window crosses midnight.
 */
export function parseOpenHours(openHours: string): {
  closingHours: string;
  isOvernight: boolean;
} {
  const match = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(openHours.trim());
  if (!match) {
    throw new Error(`Invalid open_hours format: "${openHours}"`);
  }
  const openMinutes = Number(match[1]) * 60 + Number(match[2]);
  const closeMinutes = Number(match[3]) * 60 + Number(match[4]);
  return {
    closingHours: `${match[3]}:${match[4]}`,
    isOvernight: closeMinutes <= openMinutes
  };
}

/**
 * Normalizes CSV/JSON boolean representations (boolean or "True"/"False").
 */
export function normalizeBoolean(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase();
    if (lower === "true") return true;
    if (lower === "false") return false;
  }
  throw new Error(`Invalid boolean value: ${String(value)}`);
}

/**
 * Resolves the default extracted dataset directory.
 */
export function resolveDatasetDir(repoRoot: string): string {
  return path.join(repoRoot, "data", "extracted", "twiggy_genie_v1");
}

/**
 * Validates and upserts the official Twiggy Genie dataset inside a transaction.
 * Any validation or foreign-key error rolls back the entire import.
 */
export async function seedDataset(
  prisma: PrismaClient,
  datasetDir: string
): Promise<SeedSummary> {
  const restaurantsPath = path.join(datasetDir, "restaurants.json");
  const dishesPath = path.join(datasetDir, "dishes.json");

  const rawRestaurants = JSON.parse(fs.readFileSync(restaurantsPath, "utf8")) as unknown[];
  const rawDishes = JSON.parse(fs.readFileSync(dishesPath, "utf8")) as unknown[];

  const restaurants = rawRestaurants.map((item) => RestaurantSchema.parse(item));
  const restaurantIds = new Set<string>();
  for (const r of restaurants) {
    if (restaurantIds.has(r.id)) {
      throw new Error(`Duplicate restaurant ID in dataset: ${r.id}`);
    }
    restaurantIds.add(r.id);
  }

  const dishes = rawDishes.map((item) => DishSchema.parse(item));
  const dishIds = new Set<string>();
  for (const d of dishes) {
    if (dishIds.has(d.id)) {
      throw new Error(`Duplicate dish ID in dataset: ${d.id}`);
    }
    if (!restaurantIds.has(d.restaurant_id)) {
      throw new Error(`Dish ${d.id} references unknown restaurant ${d.restaurant_id}`);
    }
    dishIds.add(d.id);
  }

  let overnightRestaurantsCount = 0;

  await prisma.$transaction(
    async (tx) => {
      const [existingRestCount, existingDishCount] = await Promise.all([
        tx.restaurant.count(),
        tx.dish.count()
      ]);

      if (existingRestCount === 0 && existingDishCount === 0) {
        await tx.restaurant.createMany({
          data: restaurants.map((r) => {
            const { closingHours, isOvernight } = parseOpenHours(r.open_hours);
            if (isOvernight) overnightRestaurantsCount += 1;
            return {
              id: r.id,
              name: r.name,
              city: r.city,
              cuisine: r.cuisine,
              description: r.description,
              lat: r.lat,
              lng: r.lng,
              rating: r.rating,
              openHours: r.open_hours,
              closingHours,
              isOvernight,
              isOpen: r.is_open,
              priceBand: r.price_band
            };
          }),
          skipDuplicates: true
        });
        await tx.dish.createMany({
          data: dishes.map((d) => ({
            id: d.id,
            restaurantId: d.restaurant_id,
            name: d.name,
            vegType: d.veg_type,
            jainFriendly: d.jain_friendly,
            spiceLevel: d.spice_level,
            allergens: d.allergens,
            pricePaise: d.price * 100,
            prepMinutes: d.prep_minutes,
            rating: d.rating,
            isAvailable: true
          })),
          skipDuplicates: true
        });
        return;
      }

      for (const r of restaurants) {
        const { closingHours, isOvernight } = parseOpenHours(r.open_hours);
        if (isOvernight) overnightRestaurantsCount += 1;

        await tx.restaurant.upsert({
          where: { id: r.id },
          create: {
            id: r.id,
            name: r.name,
            city: r.city,
            cuisine: r.cuisine,
            description: r.description,
            lat: r.lat,
            lng: r.lng,
            rating: r.rating,
            openHours: r.open_hours,
            closingHours,
            isOvernight,
            isOpen: r.is_open,
            priceBand: r.price_band
          },
          update: {
            name: r.name,
            city: r.city,
            cuisine: r.cuisine,
            description: r.description,
            lat: r.lat,
            lng: r.lng,
            rating: r.rating,
            openHours: r.open_hours,
            closingHours,
            isOvernight,
            isOpen: r.is_open,
            priceBand: r.price_band
          }
        });
      }

      const chunkSize = 100;
      for (let i = 0; i < dishes.length; i += chunkSize) {
        const chunk = dishes.slice(i, i + chunkSize);
        await Promise.all(
          chunk.map((d) =>
            tx.dish.upsert({
              where: { id: d.id },
              create: {
                id: d.id,
                restaurantId: d.restaurant_id,
                name: d.name,
                vegType: d.veg_type,
                jainFriendly: d.jain_friendly,
                spiceLevel: d.spice_level,
                allergens: d.allergens,
                pricePaise: d.price * 100,
                prepMinutes: d.prep_minutes,
                rating: d.rating,
                isAvailable: true
              },
              update: {
                restaurantId: d.restaurant_id,
                name: d.name,
                vegType: d.veg_type,
                jainFriendly: d.jain_friendly,
                spiceLevel: d.spice_level,
                allergens: d.allergens,
                pricePaise: d.price * 100,
                prepMinutes: d.prep_minutes,
                rating: d.rating,
                isAvailable: true
              }
            })
          )
        );
      }
    },
    { timeout: 240_000 }
  );

  const cities = new Set(restaurants.map((r) => r.city));

  return {
    restaurantsUpserted: restaurants.length,
    dishesUpserted: dishes.length,
    citiesCount: cities.size,
    overnightRestaurantsCount
  };
}

async function main() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(__dirname, "../../../..");
  dotenv.config({ path: path.join(repoRoot, ".env") });

  const prisma = new PrismaClient();
  try {
    const datasetDir = resolveDatasetDir(repoRoot);
    const summary = await seedDataset(prisma, datasetDir);
    console.log("Twiggy Genie Dataset Seed Summary:");
    console.log(`  Restaurants upserted: ${summary.restaurantsUpserted}`);
    console.log(`  Dishes upserted:      ${summary.dishesUpserted}`);
    console.log(`  Cities covered:       ${summary.citiesCount}`);
    console.log(`  Overnight venues:     ${summary.overnightRestaurantsCount}`);
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main().catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  });
}

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveDatasetDir, seedDataset } from "../db/seed.js";
import { getDatabaseStats } from "../db/verify.js";
import { createTestPrismaClient } from "./testDb.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");

describe("dataset seeding and idempotency (isolated test DB)", () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = createTestPrismaClient();
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE order_status_history, order_items, orders, order_confirmations, cart_items, carts, messages, conversations, api_tokens, sessions, addresses, user_profiles, users, dishes, restaurants CASCADE`
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("imports exactly 120 restaurants, 3,000 dishes, 6 cities, preserves IDs, and converts prices to paise", async () => {
    const datasetDir = resolveDatasetDir(repoRoot);
    const summary = await seedDataset(prisma, datasetDir);

    expect(summary.restaurantsUpserted).toBe(120);
    expect(summary.dishesUpserted).toBe(3000);
    expect(summary.citiesCount).toBe(6);

    const stats = await getDatabaseStats(prisma);
    expect(stats.totalRestaurants).toBe(120);
    expect(stats.totalDishes).toBe(3000);
    expect(stats.totalCities).toBe(6);
    expect(stats.orphanDishCount).toBe(0);
    expect(stats.duplicateSourceIdCount).toBe(0);

    const r001 = await prisma.restaurant.findUnique({ where: { id: "R001" } });
    expect(r001?.name).toBe("Chaat Hub 1");

    const d0001 = await prisma.dish.findUnique({ where: { id: "D0001" } });
    expect(d0001?.pricePaise).toBe(34300);
  });

  it("produces identical counts on repeated seeding", async () => {
    const datasetDir = resolveDatasetDir(repoRoot);
    await seedDataset(prisma, datasetDir);
    const stats = await getDatabaseStats(prisma);

    expect(stats.totalRestaurants).toBe(120);
    expect(stats.totalDishes).toBe(3000);
    expect(stats.totalCities).toBe(6);
    expect(stats.duplicateSourceIdCount).toBe(0);
  });

  it("rolls back safely when invalid records are encountered", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "twiggy-bad-seed-"));
    try {
      fs.writeFileSync(
        path.join(tmpDir, "restaurants.json"),
        JSON.stringify([
          {
            id: "R999",
            name: "Temp Test Restaurant",
            city: "Bengaluru",
            cuisine: "South Indian",
            description: "Valid restaurant",
            lat: 12.97,
            lng: 77.59,
            rating: 4.5,
            open_hours: "10:00-23:00",
            is_open: true,
            price_band: 2
          }
        ])
      );
      // Dish references missing restaurant R888 -> should fail validation & not insert R999
      fs.writeFileSync(
        path.join(tmpDir, "dishes.json"),
        JSON.stringify([
          {
            id: "D9999",
            restaurant_id: "R888",
            name: "Orphan Dish",
            veg_type: "veg",
            jain_friendly: true,
            spice_level: 1,
            allergens: [],
            price: 100,
            prep_minutes: 10,
            rating: 4.0
          }
        ])
      );

      await expect(seedDataset(prisma, tmpDir)).rejects.toThrow(/unknown restaurant/i);

      const tempRestaurant = await prisma.restaurant.findUnique({ where: { id: "R999" } });
      expect(tempRestaurant).toBeNull();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

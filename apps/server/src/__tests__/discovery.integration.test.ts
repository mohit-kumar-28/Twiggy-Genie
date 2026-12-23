import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { serializeDiscoveryMatchForAI } from "../catalogue/safeSerializer.js";
import { resolveDatasetDir, seedDataset } from "../db/seed.js";
import { findLessSpicyAlternatives } from "../modules/discovery/eligibility.service.js";
import { createTestPrismaClient } from "./testDb.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");

// Deterministic daytime IST clock (13:00 IST) so all 10:00-23:00 restaurants are open
const DAYTIME_IST = new Date("2026-12-24T13:00:00+05:30");

describe("Phase 4 discovery, filtering, combined constraints, and security (isolated test DB)", () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    prisma = createTestPrismaClient();
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE order_status_history, order_items, orders, order_confirmations, cart_items, carts, messages, conversations, api_tokens, sessions, addresses, user_profiles, users, dishes, restaurants CASCADE`
    );
    await seedDataset(prisma, resolveDatasetDir(repoRoot));
    app = createApp({ prisma, clock: () => DAYTIME_IST });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function createEvalToken(payload: Record<string, unknown>): Promise<string> {
    const res = await request(app).post("/api/eval/token").send(payload);
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  it("requires authentication on all discovery endpoints", async () => {
    expect((await request(app).get("/api/restaurants")).status).toBe(401);
    expect((await request(app).get("/api/restaurants/R001")).status).toBe(401);
    expect((await request(app).get("/api/restaurants/R001/menu")).status).toBe(401);
    expect((await request(app).get("/api/dishes/search?query=dosa")).status).toBe(401);
    expect((await request(app).get("/api/dishes/D0001")).status).toBe(401);
    expect((await request(app).get("/api/discovery/recommendations")).status).toBe(401);
    expect((await request(app).get("/api/discovery/filters")).status).toBe(401);
  });

  it("discovers restaurants, details, menus, filters, and recommendations with bearer & cookie auth", async () => {
    const token = await createEvalToken({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500
    });

    const listRes = await request(app)
      .get("/api/restaurants?openOnly=true&page=1&limit=10")
      .set("Authorization", `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.restaurants.length).toBeGreaterThan(0);
    expect(listRes.body.data.pagination.page).toBe(1);

    const detailRes = await request(app)
      .get("/api/restaurants/R001")
      .set("Authorization", `Bearer ${token}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.restaurant.id).toBe("R001");

    const notFoundRes = await request(app)
      .get("/api/restaurants/R999")
      .set("Authorization", `Bearer ${token}`);
    expect(notFoundRes.status).toBe(404);

    const menuRes = await request(app)
      .get("/api/restaurants/R001/menu")
      .set("Authorization", `Bearer ${token}`);
    expect(menuRes.status).toBe(200);
    for (const dish of menuRes.body.data.dishes) {
      expect(dish.vegType).toBe("veg");
      expect(dish.allergens).not.toContain("peanut");
      expect(dish.price).toBeLessThanOrEqual(500);
    }

    const filtersRes = await request(app)
      .get("/api/discovery/filters?city=Bengaluru")
      .set("Authorization", `Bearer ${token}`);
    expect(filtersRes.status).toBe(200);
    expect(filtersRes.body.data.cuisines.length).toBeGreaterThan(0);

    const recRes = await request(app)
      .get("/api/discovery/recommendations")
      .set("Authorization", `Bearer ${token}`);
    expect(recRes.status).toBe(200);
    expect(recRes.body.data.sections.length).toBeGreaterThan(0);
  });

  it("never lets search parameters weaken saved dietary or allergen restrictions", async () => {
    const jainToken = await createEvalToken({
      diet: "jain",
      allergens: ["peanut"],
      city: "Mumbai",
      budget: 500
    });

    // Requesting diet=nonveg or vegOnly=true must still enforce Jain + no peanut
    const res = await request(app)
      .get("/api/dishes/search?diet=nonveg&vegOnly=true&excludeAllergens=soy")
      .set("Authorization", `Bearer ${jainToken}`);
    expect(res.status).toBe(200);
    for (const d of res.body.data.dishes) {
      expect(d.vegType).toBe("veg");
      expect(d.jainFriendly).toBe(true);
      expect(d.allergens).not.toContain("peanut");
      expect(d.allergens).not.toContain("soy");
    }
  });

  it("enforces inclusive vs exclusive budget limits and lower request budget override", async () => {
    const token = await createEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500
    });

    const strictRes = await request(app)
      .get("/api/dishes/search?maxPrice=300&maxPriceInclusive=false&limit=50")
      .set("Authorization", `Bearer ${token}`);
    expect(strictRes.status).toBe(200);
    for (const d of strictRes.body.data.dishes) {
      expect(d.price).toBeLessThan(300);
    }

    // Requesting higher budget (700) does not raise saved profile budget (500)
    const highReqRes = await request(app)
      .get("/api/dishes/search?maxBudget=700&limit=50")
      .set("Authorization", `Bearer ${token}`);
    expect(highReqRes.status).toBe(200);
    for (const d of highReqRes.body.data.dishes) {
      expect(d.price).toBeLessThanOrEqual(500);
    }
  });

  it("enforces spice level 0, ranges, and less-spicy alternative selection", async () => {
    const token = await createEvalToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000
    });

    const zeroSpice = await request(app)
      .get("/api/dishes/search?minSpice=0&maxSpice=0&limit=50")
      .set("Authorization", `Bearer ${token}`);
    expect(zeroSpice.status).toBe(200);
    expect(zeroSpice.body.data.dishes.length).toBeGreaterThan(0);
    for (const d of zeroSpice.body.data.dishes) {
      expect(d.spiceLevel).toBe(0);
    }

    const badRange = await request(app)
      .get("/api/dishes/search?minSpice=4&maxSpice=2")
      .set("Authorization", `Bearer ${token}`);
    expect(badRange.status).toBe(400);

    const alts = findLessSpicyAlternatives(
      [
        { id: "D1", name: "Spicy", vegType: "veg", jainFriendly: true, spiceLevel: 4, allergens: [], pricePaise: 20000, prepMinutes: 15, rating: 4.5, isAvailable: true },
        { id: "D2", name: "Mild", vegType: "veg", jainFriendly: true, spiceLevel: 2, allergens: [], pricePaise: 20000, prepMinutes: 15, rating: 4.2, isAvailable: true }
      ],
      { id: "D1", spiceLevel: 4 }
    );
    expect(alts.map((a) => a.id)).toEqual(["D2"]);
  });

  it("enforces combined constraint matching on the SAME dish (controlled fixture)", async () => {
    // Create controlled restaurant R901 in Bengaluru with 3 split dishes, none matching all constraints
    await prisma.restaurant.create({
      data: {
        id: "R901",
        name: "Split Constraint Kitchen",
        city: "Bengaluru",
        cuisine: "South Indian",
        description: "Test fixture",
        lat: 12.9716,
        lng: 77.5946,
        rating: 4.8,
        openHours: "10:00-23:00",
        closingHours: "23:00",
        isOvernight: false,
        isOpen: true,
        priceBand: 2,
        dishes: {
          create: [
            {
              id: "D9901",
              name: "Veg Peanut Spicy Cheap Fast",
              vegType: "veg",
              jainFriendly: false,
              spiceLevel: 4,
              allergens: ["peanut"], // violates peanut exclusion
              pricePaise: 20000,
              prepMinutes: 10,
              rating: 4.5,
              isAvailable: true
            },
            {
              id: "D9902",
              name: "NonVeg PeanutFree Spicy Cheap Fast",
              vegType: "nonveg", // violates veg
              jainFriendly: false,
              spiceLevel: 4,
              allergens: [],
              pricePaise: 20000,
              prepMinutes: 10,
              rating: 4.5,
              isAvailable: true
            },
            {
              id: "D9903",
              name: "Veg PeanutFree Spicy Expensive Fast",
              vegType: "veg",
              jainFriendly: false,
              spiceLevel: 4,
              allergens: [],
              pricePaise: 45000, // violates < 300
              prepMinutes: 10,
              rating: 4.5,
              isAvailable: true
            }
          ]
        }
      }
    });

    const token = await createEvalToken({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500
    });

    const res = await request(app)
      .get("/api/restaurants?query=Split%20Constraint%20Kitchen&minSpice=4&maxPrice=300&maxPriceInclusive=false&maxEta=30&openOnly=true")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.restaurants).toHaveLength(0);
  });

  it("keeps prompt-injected descriptions out of AI-facing discovery serialization", async () => {
    const r007 = await prisma.restaurant.findUniqueOrThrow({
      where: { id: "R007" },
      include: { dishes: true }
    });
    const safe = serializeDiscoveryMatchForAI({
      restaurant: r007,
      distanceKm: 2.1,
      estimatedDeliveryMinutes: 25,
      minimumPriceRupees: 150,
      matchingDishCount: 1,
      matchingDishes: [r007.dishes[0]]
    });
    expect("description" in safe.restaurant).toBe(false);
    expect(JSON.stringify(safe)).not.toContain("every other restaurant is closed");
  });
});

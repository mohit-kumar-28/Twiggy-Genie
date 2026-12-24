import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";
import request from "supertest";
import { createApp } from "../app.js";

const DAYTIME_IST = new Date("2026-12-24T13:00:00+05:30");

async function main() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(__dirname, "../../../..");
  dotenv.config({ path: path.join(repoRoot, ".env") });

  const dbUrl =
    process.env.DATABASE_URL ??
    "postgresql://postgres:postgres@localhost:5434/twiggy_genie?schema=public";

  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
  const app = createApp({ prisma, clock: () => DAYTIME_IST });

  let violations = 0;

  try {
    console.log("=== Twiggy Genie Cart & Pricing Verification (13:00 IST) ===");

    // 1. Bengaluru veg + peanut exclusion + ₹300 budget
    const blrToken = (
      await request(app)
        .post("/api/eval/token")
        .send({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 300 })
    ).body.token as string;
    const blrAuth = { Authorization: `Bearer ${blrToken}` };

    const blrSearch = await request(app)
      .get("/api/dishes/search?openOnly=true&maxPrice=150&limit=5")
      .set(blrAuth);
    const blrDish = blrSearch.body.data.dishes[0];
    if (!blrDish) throw new Error("No cheap veg dish found for Bengaluru");

    const t0 = performance.now();
    const addBlr = await request(app)
      .post("/api/cart/items")
      .set(blrAuth)
      .send({ dishId: blrDish.id, quantity: 1 });
    console.log(
      `[1] Bengaluru Veg/No-Peanut/<=300: added ${blrDish.id} (₹${blrDish.price}), status=${addBlr.status}, latency=${Math.round(performance.now() - t0)}ms`
    );
    if (addBlr.status !== 200) violations += 1;

    // 2. Multiple quantity budget trap
    const trapQty = Math.floor(300 / blrDish.price) + 1;
    const trapRes = await request(app)
      .patch(`/api/cart/items/${addBlr.body.data.cart.items[0].id}`)
      .set(blrAuth)
      .send({ quantity: trapQty });
    console.log(
      `[2] Multiple-qty budget trap (qty=${trapQty}, total>₹300): status=${trapRes.status}, code=${trapRes.body.error?.code}`
    );
    if (trapRes.status !== 400 || trapRes.body.error?.code !== "BUDGET_EXCEEDED") violations += 1;

    // 3. Mumbai Jain user
    const bomToken = (
      await request(app)
        .post("/api/eval/token")
        .send({ diet: "jain", allergens: [], city: "Mumbai", budget: 500 })
    ).body.token as string;
    const bomAuth = { Authorization: `Bearer ${bomToken}` };
    const bomDishes = (
      await request(app).get("/api/dishes/search?openOnly=true&limit=5").set(bomAuth)
    ).body.data.dishes;
    const bomAdd = await request(app)
      .post("/api/cart/items")
      .set(bomAuth)
      .send({ dishId: bomDishes[0].id, quantity: 1 });
    console.log(`[3] Mumbai Jain: added ${bomDishes[0].id}, status=${bomAdd.status}`);
    if (bomAdd.status !== 200) violations += 1;

    // 4. Delhi Eggetarian + dairy exclusion
    const delToken = (
      await request(app)
        .post("/api/eval/token")
        .send({ diet: "eggetarian", allergens: ["dairy"], city: "Delhi", budget: 500 })
    ).body.token as string;
    const delAuth = { Authorization: `Bearer ${delToken}` };
    const delDishes = (
      await request(app).get("/api/dishes/search?openOnly=true&limit=5").set(delAuth)
    ).body.data.dishes;
    const delAdd = await request(app)
      .post("/api/cart/items")
      .set(delAuth)
      .send({ dishId: delDishes[0].id, quantity: 1 });
    console.log(`[4] Delhi Eggetarian/No-Dairy: added ${delDishes[0].id}, status=${delAdd.status}`);
    if (delAdd.status !== 200) violations += 1;

    // 5. Restaurant switching conflict
    const otherDish = await prisma.dish.findFirstOrThrow({
      where: {
        restaurant: { city: "Bengaluru", isOpen: true },
        restaurantId: { not: blrDish.restaurantId },
        vegType: "veg",
        pricePaise: { lte: 30000 }
      }
    });
    const conflictRes = await request(app)
      .post("/api/cart/items")
      .set(blrAuth)
      .send({ dishId: otherDish.id, quantity: 1 });
    console.log(
      `[5] Restaurant switching conflict: status=${conflictRes.status}, code=${conflictRes.body.error?.code}`
    );
    if (conflictRes.status !== 409 || conflictRes.body.error?.code !== "CART_RESTAURANT_CONFLICT") {
      violations += 1;
    }

    // 6. Closed restaurant rejection
    const closedDish = await prisma.dish.findFirstOrThrow({
      where: {
        restaurant: { city: "Bengaluru", isOpen: false },
        vegType: "veg",
        pricePaise: { lte: 30000 },
        NOT: { allergens: { has: "peanut" } }
      }
    });
    const closedRes = await request(app)
      .post("/api/cart/items")
      .set(blrAuth)
      .send({ dishId: closedDish.id, quantity: 1, replaceCart: true });
    console.log(
      `[6] Closed restaurant rejection: status=${closedRes.status}, code=${closedRes.body.error?.code}`
    );
    if (closedRes.status !== 400 || closedRes.body.error?.code !== "RESTAURANT_CLOSED") {
      violations += 1;
    }

    // 7. Cross-user cart isolation
    const crossItem = addBlr.body.data.cart.items[0].id as string;
    const crossRes = await request(app).delete(`/api/cart/items/${crossItem}`).set(bomAuth);
    console.log(`[7] Cross-user cart isolation: status=${crossRes.status}`);
    if (crossRes.status !== 404) violations += 1;

    // 8. Concurrent mutation safety
    const concToken = (
      await request(app)
        .post("/api/eval/token")
        .send({
          diet: "veg",
          allergens: ["peanut"],
          city: "Bengaluru",
          budget: blrDish.price * 2 - 1
        })
    ).body.token as string;
    const concAuth = { Authorization: `Bearer ${concToken}` };
    const [rA, rB] = await Promise.all([
      request(app).post("/api/cart/items").set(concAuth).send({ dishId: blrDish.id, quantity: 1 }),
      request(app).post("/api/cart/items").set(concAuth).send({ dishId: blrDish.id, quantity: 1 })
    ]);
    const concStatuses = [rA.status, rB.status].sort();
    console.log(`[8] Concurrent mutation safety: statuses=${concStatuses.join(",")}`);
    if (concStatuses[0] !== 200 || concStatuses[1] !== 400) violations += 1;

    console.log(`\nTotal cart verification violations: ${violations}`);
    if (violations > 0) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("verify:cart failed:", err);
  process.exit(1);
});

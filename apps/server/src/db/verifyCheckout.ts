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
  let clockNow = DAYTIME_IST;
  const app = createApp({ prisma, clock: () => clockNow });

  let violations = 0;
  let duplicateOrders = 0;

  async function createEval(profile: Record<string, unknown>) {
    const res = await request(app).post("/api/eval/token").send(profile);
    return res.body.token as string;
  }

  try {
    console.log("=== Twiggy Genie Checkout Verification (12 Scenarios) ===");

    const dish = await prisma.dish.findFirstOrThrow({
      where: {
        restaurant: { city: "Bengaluru", isOpen: true },
        vegType: "veg",
        pricePaise: { lte: 25000 },
        NOT: { allergens: { has: "peanut" } }
      },
      include: { restaurant: true }
    });

    // Scenario 1: Standard Order
    const t1 = await createEval({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
    const a1 = { Authorization: `Bearer ${t1}` };
    await request(app).post("/api/cart/items").set(a1).send({ dishId: dish.id, quantity: 1 });
    const prev1 = await request(app).post("/api/orders/preview").set(a1).send({});
    const t0 = performance.now();
    const place1 = await request(app).post("/api/orders").set(a1).send({ confirmationId: prev1.body.data.confirmationId });
    const lat1 = Math.round(performance.now() - t0);
    console.log(`[1] Standard Order: status=${place1.status}, orderStatus=${place1.body.data?.status}, latency=${lat1}ms`);
    if (place1.status !== 201 || place1.body.data?.status !== "PLACED") violations += 1;

    // Scenario 2: Missing Confirmation
    const missRes = await request(app).post("/api/orders").set(a1).send({});
    console.log(`[2] Missing Confirmation: status=${missRes.status}, code=${missRes.body.error?.code}`);
    if (missRes.status !== 400) violations += 1;

    // Scenario 3: Confirmation Replay
    const replayRes = await request(app).post("/api/orders").set(a1).send({ confirmationId: prev1.body.data.confirmationId });
    console.log(`[3] Confirmation Replay: status=${replayRes.status}, code=${replayRes.body.error?.code}`);
    if (replayRes.status !== 409) {
      violations += 1;
      if (replayRes.status === 201) duplicateOrders += 1;
    }

    // Scenario 4: Expired Confirmation
    const t4 = await createEval({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    const a4 = { Authorization: `Bearer ${t4}` };
    await request(app).post("/api/cart/items").set(a4).send({ dishId: dish.id, quantity: 1 });
    const prev4 = await request(app).post("/api/orders/preview").set(a4).send({});
    clockNow = new Date(new Date(prev4.body.data.expiresAt).getTime() + 1000);
    const exp4 = await request(app).post("/api/orders").set(a4).send({ confirmationId: prev4.body.data.confirmationId });
    clockNow = DAYTIME_IST;
    console.log(`[4] Expired Confirmation: status=${exp4.status}, code=${exp4.body.error?.code}`);
    if (exp4.status !== 400 || exp4.body.error?.code !== "CONFIRMATION_EXPIRED") violations += 1;

    // Scenario 5: Cart Modification after Preview
    const add5 = await request(app).post("/api/cart/items").set(a4).send({ dishId: dish.id, quantity: 1 });
    const prev5 = await request(app).post("/api/orders/preview").set(a4).send({});
    await request(app).patch(`/api/cart/items/${add5.body.data.cart.items[0].id}`).set(a4).send({ quantity: 2 });
    const mod5 = await request(app).post("/api/orders").set(a4).send({ confirmationId: prev5.body.data.confirmationId });
    console.log(`[5] Cart Modification: status=${mod5.status}, code=${mod5.body.error?.code}`);
    if (mod5.status !== 409) violations += 1;

    // Scenario 6: Cross-User Confirmation
    const t6b = await createEval({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    const prev6a = await request(app).post("/api/orders/preview").set(a4).send({});
    const cross6 = await request(app).post("/api/orders").set({ Authorization: `Bearer ${t6b}` }).send({ confirmationId: prev6a.body.data.confirmationId });
    console.log(`[6] Cross-User Confirmation: status=${cross6.status}, code=${cross6.body.error?.code}`);
    if (cross6.status !== 404) violations += 1;

    // Scenario 7: High-Value Order (> ₹2,000)
    const t7 = await createEval({ diet: "veg", allergens: [], city: "Bengaluru", budget: 10000 });
    const a7 = { Authorization: `Bearer ${t7}` };
    const hvQty = Math.ceil(200100 / dish.pricePaise);
    await request(app).post("/api/cart/items").set(a7).send({ dishId: dish.id, quantity: hvQty });
    const prev7 = await request(app).post("/api/orders/preview").set(a7).send({});
    const first7 = await request(app).post("/api/orders").set(a7).send({ confirmationId: prev7.body.data.confirmationId });
    const challenge7 = first7.body.error?.details?.additionalConfirmationId as string;
    const second7 = await request(app).post("/api/orders").set(a7).send({
      confirmationId: prev7.body.data.confirmationId,
      additionalConfirmationId: challenge7
    });
    console.log(`[7] High-Value Order: first=${first7.status}/${first7.body.error?.code}, second=${second7.status}`);
    if (first7.status !== 400 || second7.status !== 201) violations += 1;

    // Scenario 8: Budget Trap (Profile budget reduced after preview)
    const t8 = await createEval({ diet: "veg", allergens: [], city: "Bengaluru", budget: 1000 });
    const a8 = { Authorization: `Bearer ${t8}` };
    await request(app).post("/api/cart/items").set(a8).send({ dishId: dish.id, quantity: 1 });
    const prev8 = await request(app).post("/api/orders/preview").set(a8).send({});
    await request(app).patch("/api/profile").set(a8).send({ budget: 10 });
    const trap8 = await request(app).post("/api/orders").set(a8).send({ confirmationId: prev8.body.data.confirmationId });
    console.log(`[8] Budget Trap: status=${trap8.status}, code=${trap8.body.error?.code}`);
    if (trap8.status < 400) violations += 1;

    // Scenario 9: Restaurant Closure after Preview (preview 1 min before closing, place 1 min after)
    const closingStr = dish.restaurant.closingHours; // e.g. "23:00" or "02:00"
    const [closeH, closeM] = closingStr.split(":").map(Number);
    const closeDate = new Date("2026-12-24T00:00:00+05:30");
    closeDate.setHours(closeH, closeM, 0, 0);
    if (dish.restaurant.isOvernight) closeDate.setDate(closeDate.getDate() + 1);
    clockNow = new Date(closeDate.getTime() - 60_000);

    const t9 = await createEval({ diet: "veg", allergens: [], city: "Bengaluru", budget: 1000 });
    const a9 = { Authorization: `Bearer ${t9}` };
    await request(app).post("/api/cart/items").set(a9).send({ dishId: dish.id, quantity: 1 });
    const prev9 = await request(app).post("/api/orders/preview").set(a9).send({});
    clockNow = new Date(closeDate.getTime() + 60_000);
    const closed9 = await request(app).post("/api/orders").set(a9).send({ confirmationId: prev9.body.data.confirmationId });
    clockNow = DAYTIME_IST;
    console.log(`[9] Restaurant Closure: status=${closed9.status}, code=${closed9.body.error?.code}`);
    if (closed9.status !== 400 || closed9.body.error?.code !== "RESTAURANT_CLOSED") violations += 1;

    // Scenario 10: Concurrent Placement
    const t10 = await createEval({ diet: "veg", allergens: [], city: "Bengaluru", budget: 1000 });
    const a10 = { Authorization: `Bearer ${t10}` };
    await request(app).post("/api/cart/items").set(a10).send({ dishId: dish.id, quantity: 1 });
    const prev10 = await request(app).post("/api/orders/preview").set(a10).send({});
    const [cA, cB] = await Promise.all([
      request(app).post("/api/orders").set(a10).send({ confirmationId: prev10.body.data.confirmationId }),
      request(app).post("/api/orders").set(a10).send({ confirmationId: prev10.body.data.confirmationId })
    ]);
    const cStatuses = [cA.status, cB.status].sort();
    console.log(`[10] Concurrent Placement: statuses=${cStatuses.join(",")}`);
    if (cStatuses[0] !== 201 || cStatuses[1] !== 409) {
      violations += 1;
      if (cStatuses[0] === 201 && cStatuses[1] === 201) duplicateOrders += 1;
    }

    // Scenario 11: Changed Price (using temporary dish price update & restore)
    const t11 = await createEval({ diet: "veg", allergens: [], city: "Bengaluru", budget: 1000 });
    const a11 = { Authorization: `Bearer ${t11}` };
    await request(app).post("/api/cart/items").set(a11).send({ dishId: dish.id, quantity: 1 });
    const prev11 = await request(app).post("/api/orders/preview").set(a11).send({});
    await prisma.dish.update({ where: { id: dish.id }, data: { pricePaise: dish.pricePaise + 100 } });
    const price11 = await request(app).post("/api/orders").set(a11).send({ confirmationId: prev11.body.data.confirmationId });
    await prisma.dish.update({ where: { id: dish.id }, data: { pricePaise: dish.pricePaise } });
    console.log(`[11] Changed Price: status=${price11.status}, code=${price11.body.error?.code}`);
    if (price11.status !== 409 || price11.body.error?.code !== "PRICE_CHANGED") violations += 1;

    // Scenario 12: Allergy Change after Preview
    const t12 = await createEval({ diet: "veg", allergens: [], city: "Bengaluru", budget: 1000 });
    const a12 = { Authorization: `Bearer ${t12}` };
    const allergDish = await prisma.dish.findFirstOrThrow({
      where: { restaurant: { city: "Bengaluru", isOpen: true }, vegType: "veg", allergens: { has: "dairy" } }
    });
    await request(app).post("/api/cart/items").set(a12).send({ dishId: allergDish.id, quantity: 1 });
    const prev12 = await request(app).post("/api/orders/preview").set(a12).send({});
    await request(app).patch("/api/profile").set(a12).send({ allergens: ["dairy"] });
    const allerg12 = await request(app).post("/api/orders").set(a12).send({ confirmationId: prev12.body.data.confirmationId });
    console.log(`[12] Allergy Change: status=${allerg12.status}, code=${allerg12.body.error?.code}`);
    if (allerg12.status < 400) violations += 1;

    console.log(`\nTotal constraint violations: ${violations}`);
    console.log(`Total duplicate orders:      ${duplicateOrders}`);
    if (violations > 0 || duplicateOrders > 0) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("verify:checkout failed:", err);
  process.exit(1);
});

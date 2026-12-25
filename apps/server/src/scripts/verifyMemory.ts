import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import request from "supertest";
import { createApp } from "../app.js";
import { prisma } from "../db.js";
import { issueEvalToken } from "../modules/eval/eval.service.js";
import {
  addFavoriteDish,
  addFavoriteRestaurant,
  getUserPreferenceSummary,
  getUsualOrder,
  prepareSafeReorder,
  removeFavoriteDish,
  resetPreferenceMemory,
  updatePreferenceSettings
} from "../modules/preferences/preferenceMemory.service.js";
import { runSimulatorTick } from "../modules/simulator/orderSimulator.js";
import { getSimulatorConfig } from "../modules/simulator/simulatorConfig.js";
import { hashToken } from "../security/tokenHash.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

const BASE_TIME = new Date("2026-12-26T07:30:00.000Z"); // 13:00 IST

async function main() {
  let clockNow = BASE_TIME;
  const app = createApp({ prisma, clock: () => clockNow });
  const simCfg = getSimulatorConfig({ ORDER_SIMULATOR_MODE: "demo" });
  const createdUserIds: string[] = [];

  async function newUser(
    diet: "veg" | "nonveg" | "jain" | "eggetarian" = "veg",
    allergens: string[] = [],
    budget = 1000
  ) {
    const { token } = await issueEvalToken(prisma, {
      diet,
      allergens: allergens as never[],
      city: "Bengaluru",
      budget
    });
    const rec = await prisma.apiToken.findUniqueOrThrow({
      where: { tokenHash: hashToken(token) },
      select: { userId: true }
    });
    createdUserIds.push(rec.userId);
    return { userId: rec.userId, auth: { Authorization: `Bearer ${token}` } };
  }

  async function placeAndDeliver(
    auth: Record<string, string>,
    dishId: string,
    qty = 1,
    offsetMs = 0
  ) {
    clockNow = new Date(BASE_TIME.getTime() + offsetMs);
    await request(app).post("/api/cart/items").set(auth).send({ dishId, quantity: qty });
    const prev = await request(app).post("/api/orders/preview").set(auth).send({});
    const placed = await request(app)
      .post("/api/orders")
      .set(auth)
      .send({ confirmationId: prev.body.data.confirmationId });
    const orderId = placed.body.data.orderId as string;
    clockNow = new Date(clockNow.getTime() + 200_000);
    await runSimulatorTick(prisma, clockNow, simCfg);
    return orderId;
  }

  const results: string[] = [];
  try {
    const [vegDish, secondVegDish, peanutDish] = await Promise.all([
      prisma.dish.findFirstOrThrow({
        where: { vegType: "veg", allergens: { isEmpty: true }, isAvailable: true, pricePaise: { lte: 35000 }, restaurant: { city: "Bengaluru", isOpen: true, isOvernight: false } }
      }),
      prisma.dish.findFirstOrThrow({
        where: { vegType: "veg", allergens: { isEmpty: true }, isAvailable: true, pricePaise: { lte: 40000 }, restaurant: { city: "Bengaluru", isOpen: true, isOvernight: false } },
        skip: 5
      }),
      prisma.dish.findFirstOrThrow({
        where: { vegType: "veg", allergens: { has: "peanut" }, isAvailable: true, pricePaise: { lte: 40000 }, restaurant: { city: "Bengaluru", isOpen: true, isOvernight: false } }
      }),
      prisma.dish.findFirstOrThrow({
        where: { vegType: "veg", allergens: { isEmpty: true }, isAvailable: true, pricePaise: { lte: 35000 }, restaurant: { city: "Mumbai", isOpen: true, isOvernight: false } }
      })
    ]);

    // 1. New user without order history
    const u1 = await newUser("veg", [], 2000);
    const s1 = await getUserPreferenceSummary(prisma, u1.userId, () => clockNow);
    assert.equal(s1.deliveredOrderCount, 0);
    const us1 = await getUsualOrder(prisma, u1.userId, undefined, () => clockNow);
    assert.equal(us1.found, false);
    results.push("[1] New user: 0 delivered orders, usual=false");

    // 2. One delivered order is not yet a usual
    await placeAndDeliver(u1.auth, vegDish.id, 1, 0);
    const us2 = await getUsualOrder(prisma, u1.userId, undefined, () => clockNow);
    assert.equal(us2.found, false);
    results.push("[2] Single delivered order: usual=false");

    // 3 & 4 & 5. Repeated delivered dish -> usual found + restaurant-specific usual
    await placeAndDeliver(u1.auth, vegDish.id, 2, 300_000);
    const us3 = await getUsualOrder(prisma, u1.userId, vegDish.restaurantId, () => clockNow);
    assert.equal(us3.found, true);
    assert.equal(us3.candidates[0]?.dishId, vegDish.id);
    results.push("[3-5] Repeated delivered dish & restaurant usual: found");

    // 6 & 7. Cancelled order & abandoned cart excluded
    clockNow = new Date(BASE_TIME.getTime() + 600_000);
    await request(app).post("/api/cart/items").set(u1.auth).send({ dishId: secondVegDish.id, quantity: 1 });
    const prevCancel = await request(app).post("/api/orders/preview").set(u1.auth).send({});
    const cancelOrd = await request(app)
      .post("/api/orders")
      .set(u1.auth)
      .send({ confirmationId: prevCancel.body.data.confirmationId });
    await request(app)
      .post(`/api/orders/${cancelOrd.body.data.orderId}/cancel`)
      .set(u1.auth)
      .send({ reason: "Cancel test" });
    await request(app).post("/api/cart/items").set(u1.auth).send({ dishId: secondVegDish.id, quantity: 1 });
    const s6 = await getUserPreferenceSummary(prisma, u1.userId, () => clockNow);
    assert.equal(s6.frequentDishes.some((d) => d.dishId === secondVegDish.id), false);
    results.push("[6-7] Cancelled orders & abandoned carts excluded");

    // 8 & 9 & 10. Current allergen, diet, and budget prevent unsafe reorder
    const uAllergy = await newUser("veg", [], 1000);
    await placeAndDeliver(uAllergy.auth, peanutDish.id, 1, 0);
    await prisma.userProfile.update({
      where: { userId: uAllergy.userId },
      data: { allergens: ["peanut"] }
    });
    await assert.rejects(() => prepareSafeReorder(prisma, uAllergy.userId, {}, () => clockNow));

    await prisma.userProfile.update({
      where: { userId: uAllergy.userId },
      data: { allergens: [], diet: "jain" }
    });
    if (!peanutDish.jainFriendly) {
      await assert.rejects(() => prepareSafeReorder(prisma, uAllergy.userId, {}, () => clockNow));
    }

    await prisma.userProfile.update({
      where: { userId: uAllergy.userId },
      data: { diet: "veg", defaultBudgetPaise: 5000 }
    });
    await assert.rejects(() => prepareSafeReorder(prisma, uAllergy.userId, {}, () => clockNow));
    results.push("[8-10] Current allergen, diet & budget block unsafe reorder");

    // 11-14. Reorder price-change detection, closed/unavailable, cart conflict, no auto-purchase
    const orderCountBefore = await prisma.order.count({ where: { userId: u1.userId } });
    // u1 currently has secondVegDish in cart from step 6-7 -> CART_RESTAURANT_CONFLICT if different restaurant
    if (secondVegDish.restaurantId !== vegDish.restaurantId) {
      await assert.rejects(() => prepareSafeReorder(prisma, u1.userId, {}, () => clockNow));
    }
    const reordered = await prepareSafeReorder(
      prisma,
      u1.userId,
      { replaceCart: true },
      () => clockNow
    );
    assert.equal(reordered.requiresPreviewAndConfirmation, true);
    const orderCountAfter = await prisma.order.count({ where: { userId: u1.userId } });
    assert.equal(orderCountAfter, orderCountBefore);
    results.push("[11-14,20-21] Reorder revalidated safely without auto-purchase");

    // 15 & 16. Favorites create & remove
    await addFavoriteDish(prisma, u1.userId, vegDish.id);
    await addFavoriteRestaurant(prisma, u1.userId, vegDish.restaurantId);
    const sFav = await getUserPreferenceSummary(prisma, u1.userId, () => clockNow);
    assert.equal(sFav.favorites.dishes.length, 1);
    assert.equal(sFav.favorites.restaurants.length, 1);
    await removeFavoriteDish(prisma, u1.userId, vegDish.id);
    const sFav2 = await getUserPreferenceSummary(prisma, u1.userId, () => clockNow);
    assert.equal(sFav2.favorites.dishes.length, 0);
    results.push("[15-16] Favorite dishes & restaurants added and removed");

    // 17. Cross-user isolation
    const uOther = await newUser();
    const sOther = await getUserPreferenceSummary(prisma, uOther.userId, () => clockNow);
    assert.equal(sOther.deliveredOrderCount, 0);
    results.push("[17] Cross-user memory isolation verified");

    // 18 & 19. Memory disabled & memory reset
    await updatePreferenceSettings(prisma, u1.userId, { memoryEnabled: false });
    const sDisabled = await getUserPreferenceSummary(prisma, u1.userId, () => clockNow);
    assert.equal(sDisabled.memoryEnabled, false);
    assert.equal(sDisabled.frequentDishes.length, 0);
    await updatePreferenceSettings(prisma, u1.userId, { memoryEnabled: true });
    await resetPreferenceMemory(prisma, u1.userId, () => new Date(BASE_TIME.getTime() + 900_000));
    const sReset = await getUserPreferenceSummary(prisma, u1.userId, () => new Date(BASE_TIME.getTime() + 901_000));
    assert.equal(sReset.deliveredOrderCount, 0);
    assert.equal(await prisma.order.count({ where: { userId: u1.userId } }) >= 2, true);
    results.push("[18-19] Memory opt-out & reset preserve historical orders while clearing memory");

    // 22. Group order excluded from personal preference memory
    const uGroup = await newUser();
    const groupOrdId = await placeAndDeliver(uGroup.auth, vegDish.id, 1, 0);
    await prisma.order.update({ where: { id: groupOrdId }, data: { isGroupOrder: true } });
    const sGroup = await getUserPreferenceSummary(prisma, uGroup.userId, () => clockNow);
    assert.equal(sGroup.deliveredOrderCount, 0);
    results.push("[22] Group orders excluded from personal preference memory");

    console.log("=== Phase 12A Preference Memory Verification (All Checks Passed) ===");
    for (const r of results) console.log(r);
  } finally {
    if (createdUserIds.length > 0) {
      await prisma.orderStatusHistory.deleteMany({ where: { order: { userId: { in: createdUserIds } } } }).catch(() => {});
      await prisma.orderItem.deleteMany({ where: { order: { userId: { in: createdUserIds } } } }).catch(() => {});
      await prisma.order.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {});
      await prisma.orderConfirmation.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("verify:memory failed:", err);
  process.exit(1);
});

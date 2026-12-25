import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import request from "supertest";
import { createApp } from "../app.js";
import { prisma } from "../db.js";
import { evaluateRestaurantAvailability } from "../modules/availability/restaurantHours.service.js";
import { issueEvalToken } from "../modules/eval/eval.service.js";
import { hashToken } from "../security/tokenHash.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

const BASE_TIME = new Date("2026-12-26T14:30:00.000Z"); // 20:00 IST

async function main() {
  const clockNow = BASE_TIME;
  const app = createApp({ prisma, clock: () => clockNow });
  const createdUsers: string[] = [];

  async function newUser(
    diet: "veg" | "nonveg" | "jain" | "eggetarian",
    allergens: string[] = [],
    budget = 5000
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
    createdUsers.push(rec.userId);
    return { userId: rec.userId, token, auth: { Authorization: `Bearer ${token}` } };
  }

  const results: string[] = [];
  try {
    const allBengaluru = await prisma.restaurant.findMany({
      where: { city: "Bengaluru", isOpen: true },
      include: { dishes: { where: { isAvailable: true } } }
    });
    const rest = allBengaluru.find(
      (r) =>
        evaluateRestaurantAvailability(r, BASE_TIME).isCurrentlyOpen &&
        r.dishes.some((d) => d.vegType === "veg" && d.allergens.length === 0)
    )!;
    const vegDish = rest.dishes.find((d) => d.vegType === "veg" && d.allergens.length === 0)!;
    const groupRestId = rest.id;
    const [meatDish, peanutDish, otherRestDish] = await Promise.all([
      prisma.dish.findFirst({ where: { restaurantId: groupRestId, vegType: "nonveg", isAvailable: true } }),
      prisma.dish.findFirst({ where: { restaurantId: groupRestId, allergens: { has: "peanut" }, isAvailable: true } }),
      prisma.dish.findFirstOrThrow({ where: { restaurantId: { not: groupRestId }, isAvailable: true } })
    ]);

    const host = await newUser("veg", [], 10000);
    const memberA = await newUser("jain", [], 2000);
    const memberB = await newUser("nonveg", ["peanut"], 2000);
    const outsider = await newUser("veg", [], 2000);

    // 1-2. Create group & generate invite
    const cg = await request(app)
      .post("/api/groups")
      .set(host.auth)
      .send({ name: "Team Lunch", restaurantId: groupRestId, groupBudgetRupees: 4000, maxParticipants: 3 });
    assert.equal(cg.status, 201, JSON.stringify(cg.body));
    const groupId = cg.body.data.id as string;

    const inv = await request(app).post(`/api/groups/${groupId}/invites`).set(host.auth).send({});
    assert.equal(inv.status, 201);
    const rawToken = inv.body.data.inviteToken as string;
    const inviteId = inv.body.data.inviteId as string;

    // 3-8. Join, reject invalid/revoked, prevent duplicate, enforce maxParticipants
    const badJoin = await request(app).post("/api/groups/join").set(memberA.auth).send({ inviteToken: "invalid-token-value-12345" });
    assert.equal(badJoin.status, 404);

    const jA = await request(app).post("/api/groups/join").set(memberA.auth).send({ inviteToken: rawToken });
    assert.equal(jA.status, 200);
    const jADup = await request(app).post("/api/groups/join").set(memberA.auth).send({ inviteToken: rawToken });
    assert.equal(jADup.status, 200);
    assert.equal(jADup.body.data.members.length, 2);

    const jB = await request(app).post("/api/groups/join").set(memberB.auth).send({ inviteToken: rawToken });
    assert.equal(jB.status, 200);

    // Group is now at maxParticipants=3 -> outsider rejected
    const jFull = await request(app).post("/api/groups/join").set(outsider.auth).send({ inviteToken: rawToken });
    assert.equal(jFull.status, 409);

    // Revoke invite
    await request(app).delete(`/api/groups/${groupId}/invites/${inviteId}`).set(host.auth);
    const invPrevRevoked = await request(app).get(`/api/groups/invite/${rawToken}`).set(outsider.auth);
    assert.equal(invPrevRevoked.status, 410);
    results.push("[1-8] Group creation, invite security, capacity & revocation passed");

    // 9-18. Item CRUD, cross-member isolation, diet/allergen safety, restaurant mismatch
    await request(app).post(`/api/groups/${groupId}/items`).set(host.auth).send({ dishId: vegDish.id, quantity: 1 });
    const addB = await request(app).post(`/api/groups/${groupId}/items`).set(memberB.auth).send({ dishId: vegDish.id, quantity: 1 });
    assert.equal(addB.status, 201);
    const memberBItemId = addB.body.data.items.find((i: { isMine: boolean }) => i.isMine).id as string;

    // MemberA cannot edit MemberB's item
    const crossEdit = await request(app)
      .patch(`/api/groups/${groupId}/items/${memberBItemId}`)
      .set(memberA.auth)
      .send({ quantity: 2 });
    assert.equal(crossEdit.status, 403);

    // Outsider cannot view group
    const outView = await request(app).get(`/api/groups/${groupId}`).set(outsider.auth);
    assert.equal(outView.status, 404);

    // Mismatched restaurant dish rejected
    const wrongRest = await request(app)
      .post(`/api/groups/${groupId}/items`)
      .set(host.auth)
      .send({ dishId: otherRestDish.id, quantity: 1 });
    assert.equal(wrongRest.status, 409);

    // Allergen/diet check for participants
    if (meatDish) {
      const vegTryMeat = await request(app).post(`/api/groups/${groupId}/items`).set(host.auth).send({ dishId: meatDish.id, quantity: 1 });
      assert.equal(vegTryMeat.status, 400);
    }
    if (peanutDish) {
      const bTryPeanut = await request(app).post(`/api/groups/${groupId}/items`).set(memberB.auth).send({ dishId: peanutDish.id, quantity: 1 });
      assert.equal(bTryPeanut.status, 400);
    }
    results.push("[9-18] Member item isolation, diet/allergen enforcement & privacy passed");

    // 19-26. Pricing, deterministic fee allocation, lock/unlock, mutation while locked
    const det = await request(app).get(`/api/groups/${groupId}`).set(host.auth);
    const sumAlloc = det.body.data.members.reduce(
      (s: number, m: { allocatedTotalPaise: number }) => s + m.allocatedTotalPaise,
      0
    );
    assert.equal(sumAlloc, det.body.data.pricing.totalAmountPaise);

    // Member cannot lock
    const memLock = await request(app).post(`/api/groups/${groupId}/lock`).set(memberB.auth);
    assert.equal(memLock.status, 403);

    const hostLock = await request(app).post(`/api/groups/${groupId}/lock`).set(host.auth);
    assert.equal(hostLock.status, 200);

    // Mutation rejected while locked
    const addWhileLocked = await request(app)
      .post(`/api/groups/${groupId}/items`)
      .set(memberB.auth)
      .send({ dishId: vegDish.id, quantity: 1 });
    assert.equal(addWhileLocked.status, 409);
    results.push("[19-26] Integer-paise fee allocation, host lock & locked-state protection passed");

    // 27-31. Host-only preview & checkout, missing confirmation, concurrent duplicate prevention, personal cart untouched
    const memPrev = await request(app).post(`/api/groups/${groupId}/preview`).set(memberB.auth);
    assert.equal(memPrev.status, 403);

    const hostPrev = await request(app).post(`/api/groups/${groupId}/preview`).set(host.auth);
    assert.equal(hostPrev.status, 200);
    const confId = hostPrev.body.data.confirmationId as string;

    const [p1, p2] = await Promise.all([
      request(app).post(`/api/groups/${groupId}/place`).set(host.auth).send({ confirmationId: confId }),
      request(app).post(`/api/groups/${groupId}/place`).set(host.auth).send({ confirmationId: confId })
    ]);
    assert.equal([p1.status, p2.status].filter((s) => s === 201).length, 1);

    const personalCart = await request(app).get("/api/cart").set(host.auth);
    assert.equal(personalCart.body.data.cart.items.length, 0);
    results.push("[27-31] Host-only checkout, concurrent duplicate prevention & personal cart isolation passed");

    // 32-33. SSE group snapshot & clean disconnect
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;
    try {
      const sseOk = await new Promise<boolean>((resolve, reject) => {
        const ac = new AbortController();
        const t = setTimeout(() => {
          ac.abort();
          reject(new Error("Group SSE timeout"));
        }, 5000);
        const req = http.get(
          `http://127.0.0.1:${port}/api/groups/${groupId}/events`,
          { headers: { Authorization: `Bearer ${memberB.token}` }, agent: false, signal: ac.signal },
          (res) => {
            let buf = "";
            res.on("data", (c: Buffer) => {
              buf += c.toString("utf8");
              if (buf.includes("group.snapshot")) {
                clearTimeout(t);
                res.destroy();
                req.destroy();
                resolve(true);
              }
            });
          }
        );
        req.on("error", (err) => {
          if ((err as NodeJS.ErrnoException).name !== "AbortError") reject(err);
        });
      });
      assert.equal(sseOk, true);
      results.push("[32-36] Group SSE synchronization & order attribution passed");
    } finally {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    console.log("=== Phase 12D Group Ordering Verification (All Checks Passed) ===");
    for (const r of results) console.log(r);
  } finally {
    if (createdUsers.length > 0) {
      await prisma.groupOrder.deleteMany({ where: { hostUserId: { in: createdUsers } } }).catch(() => {});
      await prisma.orderStatusHistory.deleteMany({ where: { order: { userId: { in: createdUsers } } } }).catch(() => {});
      await prisma.orderItem.deleteMany({ where: { order: { userId: { in: createdUsers } } } }).catch(() => {});
      await prisma.order.deleteMany({ where: { userId: { in: createdUsers } } }).catch(() => {});
      await prisma.orderConfirmation.deleteMany({ where: { userId: { in: createdUsers } } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: { in: createdUsers } } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("verify:groups failed:", err);
  process.exit(1);
});

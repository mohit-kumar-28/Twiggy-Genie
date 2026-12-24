import http from "node:http";
import type { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { runSimulatorTick } from "../modules/simulator/orderSimulator.js";
import { getSimulatorConfig } from "../modules/simulator/simulatorConfig.js";
import { createTestPrismaClient } from "./testDb.js";

const BASE_TIME = new Date("2026-12-24T13:00:00+05:30");

describe("Phase 7 order lifecycle, simulator, cancellation, concurrency, and SSE (isolated test DB)", () => {
  let prisma: PrismaClient;
  let clockNow = BASE_TIME;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    prisma = createTestPrismaClient();
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE order_status_history, order_items, orders, order_confirmations, cart_items, carts, messages, conversations, api_tokens, sessions, addresses, user_profiles, users, dishes, restaurants CASCADE`
    );

    await prisma.restaurant.create({
      data: {
        id: "R301",
        name: "Lifecycle Kitchen",
        city: "Bengaluru",
        cuisine: "South Indian",
        description: "Lifecycle test venue",
        lat: 12.9716,
        lng: 77.5946,
        rating: 4.8,
        openHours: "10:00-23:00",
        closingHours: "23:00",
        isOvernight: false,
        isOpen: true,
        priceBand: 2,
        dishes: {
          create: {
            id: "D3001",
            name: "Filter Coffee & Idli",
            vegType: "veg",
            jainFriendly: true,
            spiceLevel: 1,
            allergens: [],
            pricePaise: 15000,
            prepMinutes: 10,
            rating: 4.7,
            isAvailable: true
          }
        }
      }
    });

    app = createApp({ prisma, clock: () => clockNow });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function placeTestOrder(budget = 1000) {
    const tokenRes = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: [], city: "Bengaluru", budget });
    const token = tokenRes.body.token as string;
    const auth = { Authorization: `Bearer ${token}` };

    await request(app).post("/api/cart/items").set(auth).send({ dishId: "D3001", quantity: 1 });
    const prev = await request(app).post("/api/orders/preview").set(auth).send({});
    const placed = await request(app)
      .post("/api/orders")
      .set(auth)
      .send({ confirmationId: prev.body.data.confirmationId });
    expect(placed.status).toBe(201);
    return { token, auth, orderId: placed.body.data.orderId as string };
  }

  it("B: progresses order from PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED with restart catch-up", async () => {
    clockNow = BASE_TIME;
    const cfg = getSimulatorConfig({ ORDER_SIMULATOR_MODE: "demo" });
    const { auth, orderId } = await placeTestOrder();

    // Before 15s -> stays PLACED
    clockNow = new Date(BASE_TIME.getTime() + 10_000);
    await runSimulatorTick(prisma, clockNow, cfg);
    let track = await request(app).get(`/api/orders/${orderId}/track`).set(auth);
    expect(track.body.data.status).toBe("PLACED");

    // At +15s -> ACCEPTED
    clockNow = new Date(BASE_TIME.getTime() + 15_000);
    await runSimulatorTick(prisma, clockNow, cfg);
    track = await request(app).get(`/api/orders/${orderId}/track`).set(auth);
    expect(track.body.data.status).toBe("ACCEPTED");

    // Simulate offline catch-up: jump straight to +160s -> catches up PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
    clockNow = new Date(BASE_TIME.getTime() + 160_000);
    await runSimulatorTick(prisma, clockNow, cfg);
    track = await request(app).get(`/api/orders/${orderId}/track`).set(auth);
    expect(track.body.data.status).toBe("DELIVERED");
    expect(track.body.data.isTerminal).toBe(true);
    expect(track.body.data.remainingSeconds).toBe(0);
    expect(track.body.data.timeline.map((t: { status: string }) => t.status)).toEqual([
      "PLACED",
      "ACCEPTED",
      "PREPARING",
      "OUT_FOR_DELIVERY",
      "DELIVERED"
    ]);
  });

  it("C & E: enforces cancellation rules, cross-user 404, active order scope, and prevents cancelled progression", async () => {
    clockNow = BASE_TIME;
    const cfg = getSimulatorConfig({ ORDER_SIMULATOR_MODE: "demo" });
    const { auth, orderId } = await placeTestOrder();
    const other = await placeTestOrder();

    // Cross-user tracking & cancellation rejected with 404
    expect((await request(app).get(`/api/orders/${orderId}/track`).set(other.auth)).status).toBe(404);
    expect(
      (await request(app).post(`/api/orders/${orderId}/cancel`).set(other.auth).send({ reason: "Test" })).status
    ).toBe(404);

    // Active orders API returns active order
    const activeRes = await request(app).get("/api/orders?scope=active").set(auth);
    expect(activeRes.status).toBe(200);
    expect(activeRes.body.data.orders.some((o: { orderId: string }) => o.orderId === orderId)).toBe(true);

    // Cancel while PLACED -> succeeds
    const cancelRes = await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set(auth)
      .send({ reason: "Changed my mind" });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe("CANCELLED");
    expect(cancelRes.body.data.orderCancellationReason).toBe("Changed my mind");

    // Repeated cancellation rejected
    const repeatCancel = await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set(auth)
      .send({ reason: "Again" });
    expect(repeatCancel.status).toBe(409);

    // Advance `other` order to PREPARING at +45s -> cancellation rejected with CANCELLATION_NOT_ALLOWED
    clockNow = new Date(BASE_TIME.getTime() + 45_000);
    await runSimulatorTick(prisma, clockNow, cfg);
    const lateCancel = await request(app)
      .post(`/api/orders/${other.orderId}/cancel`)
      .set(other.auth)
      .send({ reason: "Too late" });
    expect(lateCancel.status).toBe(409);
    expect(lateCancel.body.error.code).toBe("CANCELLATION_NOT_ALLOWED");

    // Cancelled order never progresses even when clock advances to +300s
    clockNow = new Date(BASE_TIME.getTime() + 300_000);
    await runSimulatorTick(prisma, clockNow, cfg);
    const afterTick = await request(app).get(`/api/orders/${orderId}/track`).set(auth);
    expect(afterTick.body.data.status).toBe("CANCELLED");
  });

  it("D: handles concurrent simulator workers and cancellation race safely", async () => {
    clockNow = BASE_TIME;
    const cfg = getSimulatorConfig({ ORDER_SIMULATOR_MODE: "demo" });
    const { auth, orderId } = await placeTestOrder();

    // Two concurrent simulator workers at +15s -> only 1 ACCEPTED history entry created
    clockNow = new Date(BASE_TIME.getTime() + 15_000);
    await Promise.all([
      runSimulatorTick(prisma, clockNow, cfg),
      runSimulatorTick(prisma, clockNow, cfg)
    ]);
    const track1 = await request(app).get(`/api/orders/${orderId}/track`).set(auth);
    expect(track1.body.data.status).toBe("ACCEPTED");
    expect(track1.body.data.timeline).toHaveLength(2);

    // Race at +45s: simulator advancing to PREPARING vs user cancelling ACCEPTED order
    clockNow = new Date(BASE_TIME.getTime() + 45_000);
    const [_, cancelRace] = await Promise.all([
      runSimulatorTick(prisma, clockNow, cfg),
      request(app).post(`/api/orders/${orderId}/cancel`).set(auth).send({ reason: "Race" })
    ]);

    const finalTrack = await request(app).get(`/api/orders/${orderId}/track`).set(auth);
    const finalStatus = finalTrack.body.data.status as string;
    expect(["PREPARING", "CANCELLED"]).toContain(finalStatus);
    if (finalStatus === "CANCELLED") {
      expect(cancelRace.status).toBe(200);
      expect(finalTrack.body.data.timeline.some((t: { status: string }) => t.status === "PREPARING")).toBe(false);
    } else {
      expect(cancelRace.status).toBe(409);
      expect(finalTrack.body.data.timeline.some((t: { status: string }) => t.status === "CANCELLED")).toBe(false);
    }
  });

  it("F: streams SSE initial snapshot, live status events, and Last-Event-ID missed event recovery", async () => {
    clockNow = BASE_TIME;
    const cfg = getSimulatorConfig({ ORDER_SIMULATOR_MODE: "demo" });
    const { token, orderId } = await placeTestOrder();

    // Unauthorized SSE rejected
    expect((await request(app).get(`/api/orders/${orderId}/events`)).status).toBe(401);

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;

    try {
      const receivedChunks: string[] = [];
      let tickTriggered = false;
      await new Promise<void>((resolve, reject) => {
        const req = http.get(
          `http://127.0.0.1:${port}/api/orders/${orderId}/events`,
          { headers: { Authorization: `Bearer ${token}` } },
          (res) => {
            expect(res.statusCode).toBe(200);
            res.on("data", async (chunk: Buffer) => {
              const text = chunk.toString("utf8");
              receivedChunks.push(text);
              const joined = receivedChunks.join("");
              if (!tickTriggered && joined.includes("order.snapshot")) {
                tickTriggered = true;
                // Trigger simulator transition to ACCEPTED while connected
                clockNow = new Date(BASE_TIME.getTime() + 15_000);
                await runSimulatorTick(prisma, clockNow, cfg);
              }
              if (joined.includes("order.status_changed") && joined.includes("ACCEPTED")) {
                req.destroy();
                resolve();
              }
            });
          }
        );
        req.on("error", reject);
      });

      const fullStream = receivedChunks.join("");
      expect(fullStream).toContain("event: order.snapshot");
      expect(fullStream).toContain("event: order.status_changed");
      expect(fullStream).not.toContain(token);

      // Reconnect with Last-Event-ID: 1 after advancing to PREPARING -> recovers missed events 2 & 3
      clockNow = new Date(BASE_TIME.getTime() + 45_000);
      await runSimulatorTick(prisma, clockNow, cfg);

      const reconnectChunks: string[] = [];
      await new Promise<void>((resolve, reject) => {
        const req = http.get(
          `http://127.0.0.1:${port}/api/orders/${orderId}/events`,
          { headers: { Authorization: `Bearer ${token}`, "Last-Event-ID": "1" } },
          (res) => {
            res.on("data", (chunk: Buffer) => {
              reconnectChunks.push(chunk.toString("utf8"));
              if (reconnectChunks.join("").includes("PREPARING")) {
                req.destroy();
                resolve();
              }
            });
          }
        );
        req.on("error", reject);
      });

      expect(reconnectChunks.join("")).toContain("ACCEPTED");
      expect(reconnectChunks.join("")).toContain("PREPARING");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

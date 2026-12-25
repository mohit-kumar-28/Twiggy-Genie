import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";
import request from "supertest";
import { createApp } from "../app.js";
import { runSimulatorTick } from "../modules/simulator/orderSimulator.js";
import { getSimulatorConfig } from "../modules/simulator/simulatorConfig.js";

const BASE_TIME = new Date("2026-12-24T13:00:00+05:30");

async function main() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(__dirname, "../../../..");
  dotenv.config({ path: path.join(repoRoot, ".env") });

  const dbUrl =
    process.env.DATABASE_URL ??
    "postgresql://postgres:postgres@localhost:5434/twiggy_genie?schema=public";

  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
  let clockNow = BASE_TIME;
  const app = createApp({ prisma, clock: () => clockNow });
  const cfg = getSimulatorConfig({ ORDER_SIMULATOR_MODE: "demo" });

  let unauthorizedViolations = 0;
  let invalidTransitionViolations = 0;
  let duplicateTransitions = 0;

  async function placeOrderForUser(diet = "veg") {
    const t = (
      await request(app)
        .post("/api/eval/token")
        .send({ diet, allergens: [], city: "Bengaluru", budget: 1000 })
    ).body.token as string;
    const auth = { Authorization: `Bearer ${t}` };

    const dish = await prisma.dish.findFirstOrThrow({
      where: {
        restaurant: { city: "Bengaluru", isOpen: true },
        vegType: "veg",
        pricePaise: { lte: 30000 }
      }
    });

    await request(app).post("/api/cart/items").set(auth).send({ dishId: dish.id, quantity: 1 });
    const prev = await request(app).post("/api/orders/preview").set(auth).send({});
    const placed = await request(app)
      .post("/api/orders")
      .set(auth)
      .send({ confirmationId: prev.body.data.confirmationId });
    return { token: t, auth, orderId: placed.body.data.orderId as string };
  }

  try {
    console.log("=== Twiggy Genie Order Lifecycle & Tracking Verification (13 Scenarios) ===");

    // 1. Complete lifecycle
    clockNow = BASE_TIME;
    const u1 = await placeOrderForUser();
    for (const offsetSec of [15, 45, 105, 150]) {
      clockNow = new Date(BASE_TIME.getTime() + offsetSec * 1000);
      await runSimulatorTick(prisma, clockNow, cfg);
    }
    const t0 = performance.now();
    const tr1 = await request(app).get(`/api/orders/${u1.orderId}/track`).set(u1.auth);
    const trackLat = Math.round(performance.now() - t0);
    console.log(
      `[1] Complete Lifecycle: final=${tr1.body.data.status}, history=${tr1.body.data.timeline.length}, latency=${trackLat}ms`
    );
    if (tr1.body.data.status !== "DELIVERED" || tr1.body.data.timeline.length !== 5) {
      invalidTransitionViolations += 1;
    }

    // 2. Early cancellation (PLACED)
    clockNow = BASE_TIME;
    const u2 = await placeOrderForUser();
    const c2 = await request(app)
      .post(`/api/orders/${u2.orderId}/cancel`)
      .set(u2.auth)
      .send({ reason: "Changed my mind" });
    console.log(`[2] Early Cancellation (PLACED): status=${c2.status}, orderStatus=${c2.body.data?.status}`);
    if (c2.status !== 200 || c2.body.data?.status !== "CANCELLED") invalidTransitionViolations += 1;

    // 3. Accepted cancellation
    clockNow = BASE_TIME;
    const u3 = await placeOrderForUser();
    clockNow = new Date(BASE_TIME.getTime() + 15_000);
    await runSimulatorTick(prisma, clockNow, cfg);
    const c3 = await request(app)
      .post(`/api/orders/${u3.orderId}/cancel`)
      .set(u3.auth)
      .send({ reason: "Need to modify" });
    console.log(`[3] Accepted Cancellation: status=${c3.status}, orderStatus=${c3.body.data?.status}`);
    if (c3.status !== 200 || c3.body.data?.status !== "CANCELLED") invalidTransitionViolations += 1;

    // 4. Late cancellation (PREPARING)
    clockNow = BASE_TIME;
    const u4 = await placeOrderForUser();
    clockNow = new Date(BASE_TIME.getTime() + 45_000);
    await runSimulatorTick(prisma, clockNow, cfg);
    const c4 = await request(app)
      .post(`/api/orders/${u4.orderId}/cancel`)
      .set(u4.auth)
      .send({ reason: "Too late" });
    console.log(`[4] Late Cancellation (PREPARING): status=${c4.status}, code=${c4.body.error?.code}`);
    if (c4.status !== 409) invalidTransitionViolations += 1;

    // 5. Delivered cancellation
    const c5 = await request(app)
      .post(`/api/orders/${u1.orderId}/cancel`)
      .set(u1.auth)
      .send({ reason: "Already delivered" });
    console.log(`[5] Delivered Cancellation: status=${c5.status}, code=${c5.body.error?.code}`);
    if (c5.status !== 409) invalidTransitionViolations += 1;

    // 6 & 7. Cross-user tracking & cancellation
    const crossTrack = await request(app).get(`/api/orders/${u4.orderId}/track`).set(u1.auth);
    const crossCancel = await request(app)
      .post(`/api/orders/${u4.orderId}/cancel`)
      .set(u1.auth)
      .send({ reason: "Cross user" });
    console.log(`[6-7] Cross-User Track/Cancel: track=${crossTrack.status}, cancel=${crossCancel.status}`);
    if (crossTrack.status !== 404 || crossCancel.status !== 404) unauthorizedViolations += 1;

    // 8. Restart recovery (overdue catch-up)
    clockNow = BASE_TIME;
    const u8 = await placeOrderForUser();
    clockNow = new Date(BASE_TIME.getTime() + 200_000);
    await runSimulatorTick(prisma, clockNow, cfg);
    const tr8 = await request(app).get(`/api/orders/${u8.orderId}/track`).set(u8.auth);
    console.log(`[8] Restart Recovery: final=${tr8.body.data.status}, history=${tr8.body.data.timeline.length}`);
    if (tr8.body.data.status !== "DELIVERED" || tr8.body.data.timeline.length !== 5) {
      invalidTransitionViolations += 1;
    }

    // 9. Concurrent workers
    clockNow = BASE_TIME;
    const u9 = await placeOrderForUser();
    clockNow = new Date(BASE_TIME.getTime() + 15_000);
    await Promise.all([
      runSimulatorTick(prisma, clockNow, cfg),
      runSimulatorTick(prisma, clockNow, cfg)
    ]);
    const tr9 = await request(app).get(`/api/orders/${u9.orderId}/track`).set(u9.auth);
    console.log(`[9] Concurrent Workers: status=${tr9.body.data.status}, history=${tr9.body.data.timeline.length}`);
    if (tr9.body.data.timeline.length !== 2) duplicateTransitions += 1;

    // 10. Cancellation race
    clockNow = new Date(BASE_TIME.getTime() + 45_000);
    await Promise.all([
      runSimulatorTick(prisma, clockNow, cfg),
      request(app).post(`/api/orders/${u9.orderId}/cancel`).set(u9.auth).send({ reason: "Race" })
    ]);
    const tr10 = await request(app).get(`/api/orders/${u9.orderId}/track`).set(u9.auth);
    console.log(`[10] Cancellation Race: final=${tr10.body.data.status}`);

    // 11 & 12. SSE streaming & Last-Event-ID reconnection
    clockNow = BASE_TIME;
    const u11 = await placeOrderForUser();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;

    async function readSseUntil(
      urlPath: string,
      headers: Record<string, string>,
      opts: {
        timeoutMs?: number;
        onFrame: (frame: { id?: string; event: string; data: string }) => Promise<boolean> | boolean;
      }
    ): Promise<{ latencyMs: number; frames: Array<{ id?: string; event: string; data: string }> }> {
      const timeoutMs = opts.timeoutMs ?? 12_000;
      const start = performance.now();
      const ac = new AbortController();
      const frames: Array<{ id?: string; event: string; data: string }> = [];

      return await new Promise((resolve, reject) => {
        let settled = false;
        let buffer = "";
        let responseStream: http.IncomingMessage | null = null;

        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          ac.abort();
          responseStream?.destroy();
          reject(
            new Error(
              `SSE timeout after ${timeoutMs}ms on ${urlPath}. Frames received=${frames.length}, buffer=${JSON.stringify(buffer.slice(0, 200))}`
            )
          );
        }, timeoutMs);

        const finish = (err?: Error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          ac.abort();
          responseStream?.destroy();
          req.destroy();
          if (err) {
            reject(err);
          } else {
            resolve({ latencyMs: Math.round(performance.now() - start), frames });
          }
        };

        const req = http.get(
          `http://127.0.0.1:${port}${urlPath}`,
          { headers, agent: false, signal: ac.signal },
          (res) => {
            responseStream = res;
            if (res.statusCode !== 200) {
              finish(new Error(`SSE HTTP ${res.statusCode} on ${urlPath}`));
              return;
            }
            res.on("data", (chunk: Buffer) => {
              buffer += chunk.toString("utf8").replace(/\r\n/g, "\n");
              let idx = buffer.indexOf("\n\n");
              while (idx !== -1) {
                const rawFrame = buffer.slice(0, idx);
                buffer = buffer.slice(idx + 2);
                idx = buffer.indexOf("\n\n");

                const lines = rawFrame.split("\n");
                let id: string | undefined;
                let event = "message";
                const dataLines: string[] = [];
                for (const line of lines) {
                  if (!line || line.startsWith(":")) continue; // Ignore heartbeat/comments
                  if (line.startsWith("id:")) id = line.slice(3).trim();
                  else if (line.startsWith("event:")) event = line.slice(6).trim();
                  else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
                }
                if (dataLines.length === 0) continue;
                const frame = { id, event, data: dataLines.join("\n") };
                frames.push(frame);
                Promise.resolve(opts.onFrame(frame))
                  .then((done) => {
                    if (done) finish();
                  })
                  .catch((err) => finish(err instanceof Error ? err : new Error(String(err))));
              }
            });
            res.on("error", (err) => {
              if (!settled) finish(err);
            });
          }
        );

        req.on("error", (err) => {
          if (!settled && (err as NodeJS.ErrnoException).name !== "AbortError") {
            finish(err);
          }
        });
      });
    }

    let sseLatency = 0;
    try {
      let triggeredAccept = false;
      const liveRes = await readSseUntil(
        `/api/orders/${u11.orderId}/events`,
        { Authorization: `Bearer ${u11.token}` },
        {
          onFrame: async (frame) => {
            if (frame.event === "order.snapshot" && !triggeredAccept) {
              triggeredAccept = true;
              clockNow = new Date(BASE_TIME.getTime() + 15_000);
              await runSimulatorTick(prisma, clockNow, cfg);
              return false;
            }
            return frame.data.includes('"status":"ACCEPTED"');
          }
        }
      );
      sseLatency = liveRes.latencyMs;

      clockNow = new Date(BASE_TIME.getTime() + 45_000);
      await runSimulatorTick(prisma, clockNow, cfg);

      let recovered = false;
      await readSseUntil(
        `/api/orders/${u11.orderId}/events`,
        { Authorization: `Bearer ${u11.token}`, "Last-Event-ID": "1" },
        {
          onFrame: (frame) => {
            if (frame.data.includes('"status":"PREPARING"')) {
              recovered = true;
              return true;
            }
            return false;
          }
        }
      );
      console.log(`[11-12] SSE Streaming & Reconnect: eventLatency=${sseLatency}ms, recovered=${recovered}`);
      if (!recovered) invalidTransitionViolations += 1;
    } finally {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    // 13. Multiple active orders for one user
    clockNow = BASE_TIME;
    const dish = await prisma.dish.findFirstOrThrow({
      where: { restaurant: { city: "Bengaluru", isOpen: true }, vegType: "veg", pricePaise: { lte: 20000 } }
    });
    await request(app).post("/api/cart/items").set(u11.auth).send({ dishId: dish.id, quantity: 1 });
    const prevMulti = await request(app).post("/api/orders/preview").set(u11.auth).send({});
    await request(app).post("/api/orders").set(u11.auth).send({ confirmationId: prevMulti.body.data.confirmationId });
    const activeMulti = await request(app).get("/api/orders?scope=active").set(u11.auth);
    console.log(`[13] Multiple Active Orders: count=${activeMulti.body.data.orders.length}`);
    if (activeMulti.body.data.orders.length < 2) invalidTransitionViolations += 1;

    console.log(
      `\nSummary -> Unauthorized violations: ${unauthorizedViolations}, Invalid transitions: ${invalidTransitionViolations}, Duplicate transitions: ${duplicateTransitions}`
    );
    if (unauthorizedViolations > 0 || invalidTransitionViolations > 0 || duplicateTransitions > 0) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("verify:tracking failed:", err);
  process.exit(1);
});

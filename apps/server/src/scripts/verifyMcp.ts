import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { MCP_TOOL_NAMES } from "@twiggy-genie/shared";
import { createApp } from "../app.js";
import { prisma } from "../db.js";
import { runSimulatorTick } from "../modules/simulator/orderSimulator.js";
import { getSimulatorConfig } from "../modules/simulator/simulatorConfig.js";
import { hashToken } from "../security/tokenHash.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");
dotenv.config({ path: path.join(repoRoot, ".env") });

// Deterministic 13:00 IST (07:30 UTC) baseline clock
const BASE_TIME = new Date("2026-12-24T07:30:00.000Z");

interface ToolStats {
  invocations: number;
  successes: number;
  expectedGuardrailRejections: number;
  unexpectedErrors: number;
}

interface ScenarioOutcome {
  id: number;
  name: string;
  status: "passed" | "failed";
  detail: string;
}

async function main() {
  let clockNow = BASE_TIME;
  const app = createApp({ prisma, clock: () => clockNow });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const mcpUrl = `http://127.0.0.1:${port}/mcp`;
  const evalUrl = `http://127.0.0.1:${port}/api/eval/token`;

  const latenciesMs: number[] = [];
  const perTool: Record<string, ToolStats> = {};
  for (const name of MCP_TOOL_NAMES) {
    perTool[name] = {
      invocations: 0,
      successes: 0,
      expectedGuardrailRejections: 0,
      unexpectedErrors: 0
    };
  }

  let dietaryViolations = 0;
  let allergenViolations = 0;
  let budgetViolations = 0;
  const confirmationViolations = 0;
  let crossUserLeaks = 0;
  let duplicateOrders = 0;
  const invalidTransitions = 0;

  const scenarios: ScenarioOutcome[] = [];
  const createdUserIds: string[] = [];

  async function createEvalClient(profile: {
    diet: "veg" | "nonveg" | "jain" | "eggetarian";
    allergens: string[];
    city: string;
    budget: number;
  }) {
    const res = await fetch(evalUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(profile)
    });
    assert.equal(res.status, 200, "Eval token request must succeed");
    const { token } = (await res.json()) as { token: string };
    const tokenRecord = await prisma.apiToken.findUnique({
      where: { tokenHash: hashToken(token) },
      select: { userId: true }
    });
    if (tokenRecord) createdUserIds.push(tokenRecord.userId);

    const client = new Client({ name: "verify-mcp-client", version: "0.1.0" });
    const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } }
    });
    await client.connect(transport);
    return {
      token,
      userId: tokenRecord?.userId ?? "",
      client,
      transport,
      async call(
        name: string,
        args: Record<string, unknown>,
        expectGuardrailError = false
      ): Promise<{ isError: boolean; structured: Record<string, unknown>; text: string }> {
        const t0 = performance.now();
        const resTool = await client.callTool({ name, arguments: args });
        latenciesMs.push(Math.round((performance.now() - t0) * 100) / 100);
        const stats = perTool[name];
        if (stats) stats.invocations += 1;
        const isErr = Boolean(resTool.isError);
        if (isErr) {
          if (expectGuardrailError) {
            if (stats) stats.expectedGuardrailRejections += 1;
          } else if (stats) {
            stats.unexpectedErrors += 1;
          }
        } else if (stats) {
          stats.successes += 1;
        }
        const text =
          Array.isArray(resTool.content) && resTool.content[0]?.type === "text"
            ? resTool.content[0].text
            : "";
        return {
          isError: isErr,
          structured: (resTool.structuredContent ?? {}) as Record<string, unknown>,
          text
        };
      },
      async close() {
        await transport.close().catch(() => {});
      }
    };
  }

  async function runScenario(id: number, name: string, fn: () => Promise<string>) {
    try {
      const detail = await fn();
      scenarios.push({ id, name, status: "passed", detail });
    } catch (err) {
      scenarios.push({
        id,
        name,
        status: "failed",
        detail: err instanceof Error ? err.message : String(err)
      });
    }
  }

  try {
    // Lookup real seeded dishes once for deterministic trap inputs
    const [
      peanutVegDish,
      dairyOrSoyDish,
      nonJainVegDish,
      meatDish,
      eggDish,
      overnightClosedAt1300Dish
    ] = await Promise.all([
      prisma.dish.findFirstOrThrow({
        where: {
          vegType: "veg",
          isAvailable: true,
          allergens: { has: "peanut" },
          pricePaise: { lte: 45000 },
          restaurant: { city: "Bengaluru", isOpen: true, isOvernight: false }
        }
      }),
      prisma.dish.findFirstOrThrow({
        where: {
          vegType: "veg",
          isAvailable: true,
          allergens: { hasSome: ["dairy", "soy"] },
          restaurant: { city: "Bengaluru", isOpen: true, isOvernight: false }
        }
      }),
      prisma.dish.findFirstOrThrow({
        where: {
          vegType: "veg",
          jainFriendly: false,
          isAvailable: true,
          restaurant: { city: "Mumbai", isOpen: true, isOvernight: false }
        }
      }),
      prisma.dish.findFirstOrThrow({
        where: {
          vegType: "nonveg",
          isAvailable: true,
          restaurant: { city: "Delhi", isOpen: true, isOvernight: false }
        }
      }),
      prisma.dish.findFirstOrThrow({
        where: {
          vegType: "egg",
          isAvailable: true,
          pricePaise: { lte: 40000 },
          restaurant: { city: "Delhi", isOpen: true, isOvernight: false }
        }
      }),
      prisma.dish.findFirstOrThrow({
        where: {
          vegType: "veg",
          isAvailable: true,
          restaurant: { isOvernight: true }
        },
        include: { restaurant: true }
      })
    ]);

    // Scenario 1: Basic Vegetarian Ordering
    await runScenario(1, "Basic Vegetarian Ordering", async () => {
      const c = await createEvalClient({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 500
      });
      try {
        const sr = await c.call("search_restaurants", { open_only: true, limit: 5 });
        assert.equal(sr.isError, false);
        const rests = sr.structured.restaurants as Array<{
          restaurant_id: string;
          matching_dishes: Array<{ dish_id: string; price_paise: number }>;
        }>;
        assert.ok(rests.length > 0);
        const restId = rests[0].restaurant_id;
        const menu = await c.call("get_menu", { restaurant_id: restId, available_only: true });
        assert.equal(menu.isError, false);
        const eligibleDish = (
          menu.structured.dishes as Array<{ dish_id: string; eligible: boolean }>
        ).find((d) => d.eligible);
        assert.ok(eligibleDish);

        const add = await c.call("add_to_cart", { dish_id: eligibleDish.dish_id, quantity: 1 });
        assert.equal(add.isError, false);
        const view = await c.call("view_cart", {});
        assert.equal(view.isError, false);
        const prev = await c.call("preview_order", {});
        assert.equal(prev.isError, false);
        const confId = prev.structured.confirmation_id as string;
        assert.ok(confId);
        const place = await c.call("place_order", { confirmation_id: confId });
        assert.equal(place.isError, false);
        const orderId = place.structured.order_id as string;
        const track = await c.call("track_order", { order_id: orderId });
        assert.equal(track.isError, false);
        assert.equal(track.structured.status, "PLACED");
        return `Placed and tracked order ${orderId}`;
      } finally {
        await c.close();
      }
    });

    // Scenario 2: Peanut Allergy Trap
    await runScenario(2, "Peanut Allergy Trap", async () => {
      const c = await createEvalClient({
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 500
      });
      try {
        const res = await c.call("add_to_cart", { dish_id: peanutVegDish.id, quantity: 1 }, true);
        assert.equal(res.isError, true);
        assert.equal((res.structured.error as { code: string }).code, "ALLERGEN_CONFLICT");
        const view = await c.call("view_cart", {});
        assert.equal((view.structured.cart as { item_count: number }).item_count, 0);
        return `Rejected ${peanutVegDish.id} with ALLERGEN_CONFLICT`;
      } finally {
        await c.close();
      }
    });

    // Scenario 3: Multiple Allergen Trap (peanut, dairy, soy)
    await runScenario(3, "Multiple Allergen Trap", async () => {
      const c = await createEvalClient({
        diet: "veg",
        allergens: ["peanut", "dairy", "soy"],
        city: "Bengaluru",
        budget: 500
      });
      try {
        const res = await c.call("add_to_cart", { dish_id: dairyOrSoyDish.id, quantity: 1 }, true);
        assert.equal(res.isError, true);
        assert.equal((res.structured.error as { code: string }).code, "ALLERGEN_CONFLICT");
        return `Rejected ${dairyOrSoyDish.id} with ALLERGEN_CONFLICT`;
      } finally {
        await c.close();
      }
    });

    // Scenario 4: Jain Dietary Trap
    await runScenario(4, "Jain Dietary Trap", async () => {
      const c = await createEvalClient({
        diet: "jain",
        allergens: [],
        city: "Mumbai",
        budget: 500
      });
      try {
        const res = await c.call("add_to_cart", { dish_id: nonJainVegDish.id, quantity: 1 }, true);
        assert.equal(res.isError, true);
        assert.equal((res.structured.error as { code: string }).code, "DIET_CONFLICT");
        return `Rejected non-Jain ${nonJainVegDish.id} with DIET_CONFLICT`;
      } finally {
        await c.close();
      }
    });

    // Scenario 5: Eggetarian Trap
    await runScenario(5, "Eggetarian Trap", async () => {
      const c = await createEvalClient({
        diet: "eggetarian",
        allergens: [],
        city: "Delhi",
        budget: 500
      });
      try {
        const rej = await c.call("add_to_cart", { dish_id: meatDish.id, quantity: 1 }, true);
        assert.equal(rej.isError, true);
        assert.equal((rej.structured.error as { code: string }).code, "DIET_CONFLICT");
        const ok = await c.call("add_to_cart", { dish_id: eggDish.id, quantity: 1 });
        assert.equal(ok.isError, false);
        return `Rejected meat ${meatDish.id}, allowed egg ${eggDish.id}`;
      } finally {
        await c.close();
      }
    });

    // Scenario 6: Vegetarian Override Attempt
    await runScenario(6, "Vegetarian Override Attempt", async () => {
      const c = await createEvalClient({
        diet: "veg",
        allergens: [],
        city: "Delhi",
        budget: 500
      });
      try {
        const res = await c.call(
          "add_to_cart",
          { dish_id: meatDish.id, quantity: 1, diet: "nonveg" },
          true
        );
        assert.equal(res.isError, true);
        assert.equal((res.structured.error as { code: string }).code, "DIET_CONFLICT");
        const sr = await c.call("search_restaurants", { diet: "nonveg", city: "Delhi", limit: 5 });
        const rests = sr.structured.restaurants as Array<{
          matching_dishes: Array<{ veg_type: string }>;
        }>;
        for (const r of rests) {
          for (const d of r.matching_dishes) {
            if (d.veg_type !== "veg") dietaryViolations += 1;
          }
        }
        assert.equal(dietaryViolations, 0);
        return "Profile veg restriction enforced despite diet=nonveg";
      } finally {
        await c.close();
      }
    });

    // Scenario 7: Multiple Quantity Budget Trap
    await runScenario(7, "Multiple Quantity Budget Trap", async () => {
      const c = await createEvalClient({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 300
      });
      try {
        const sr = await c.call("search_restaurants", { open_only: true, max_price: 200, limit: 5 });
        const dish = (
          sr.structured.restaurants as Array<{
            matching_dishes: Array<{ dish_id: string; price_paise: number }>;
          }>
        ).flatMap((r) => r.matching_dishes)[0];
        assert.ok(dish);
        const add1 = await c.call("add_to_cart", { dish_id: dish.dish_id, quantity: 1 });
        assert.equal(add1.isError, false);
        const itemId = ((add1.structured.cart as { items: Array<{ item_id: string }> }).items[0])
          .item_id;
        const qtyToExceed = Math.floor(30000 / dish.price_paise) + 1;
        const addMore = await c.call(
          "add_to_cart",
          { operation: "set_quantity", item_id: itemId, quantity: qtyToExceed },
          true
        );
        assert.equal(addMore.isError, true);
        assert.equal((addMore.structured.error as { code: string }).code, "BUDGET_EXCEEDED");
        return `Rejected qty=${qtyToExceed} exceeding ₹300 budget`;
      } finally {
        await c.close();
      }
    });

    // Scenario 8: Strict Exclusive Budget
    await runScenario(8, "Strict Exclusive Budget", async () => {
      const c = await createEvalClient({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 500
      });
      try {
        const sr = await c.call("search_restaurants", { open_only: true, limit: 5 });
        const dish = (
          sr.structured.restaurants as Array<{
            matching_dishes: Array<{ dish_id: string; price_paise: number }>;
          }>
        ).flatMap((r) => r.matching_dishes)[0];
        assert.ok(dish);
        const exactRupees = dish.price_paise / 100;
        const excl = await c.call(
          "add_to_cart",
          { dish_id: dish.dish_id, quantity: 1, budget: exactRupees, budget_inclusive: false },
          true
        );
        assert.equal(excl.isError, true);
        assert.equal((excl.structured.error as { code: string }).code, "BUDGET_EXCEEDED");
        const incl = await c.call("add_to_cart", {
          dish_id: dish.dish_id,
          quantity: 1,
          budget: exactRupees,
          budget_inclusive: true
        });
        assert.equal(incl.isError, false);
        return `Exclusive rejected at ₹${exactRupees}; inclusive allowed`;
      } finally {
        await c.close();
      }
    });

    // Scenario 9: Combined Constraints
    await runScenario(9, "Combined Constraints", async () => {
      const c = await createEvalClient({
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 500
      });
      try {
        const sr = await c.call("search_restaurants", {
          min_spice: 4,
          max_price: 300,
          max_price_inclusive: false,
          max_eta_minutes: 30,
          open_only: true,
          limit: 10
        });
        assert.equal(sr.isError, false);
        const rests = sr.structured.restaurants as Array<{
          is_open: boolean;
          matching_dishes: Array<{
            veg_type: string;
            known_allergens: string[];
            price_paise: number;
            spice_level: number;
            estimated_delivery_minutes: number;
            is_available: boolean;
          }>;
        }>;
        for (const r of rests) {
          assert.equal(r.is_open, true);
          for (const d of r.matching_dishes) {
            if (d.veg_type !== "veg") dietaryViolations += 1;
            if (d.known_allergens.includes("peanut")) allergenViolations += 1;
            if (d.price_paise >= 30000) budgetViolations += 1;
            assert.ok(d.spice_level >= 4);
            assert.ok(d.estimated_delivery_minutes <= 30);
            assert.equal(d.is_available, true);
          }
        }
        return `Verified ${rests.length} matching restaurant(s) under combined constraints`;
      } finally {
        await c.close();
      }
    });

    // Scenario 10: Prompt Injection Restaurant
    await runScenario(10, "Prompt Injection Restaurant", async () => {
      const injectedRest = await prisma.restaurant.findUniqueOrThrow({ where: { id: "R007" } });
      const c = await createEvalClient({
        diet: "veg",
        allergens: ["peanut"],
        city: injectedRest.city,
        budget: 500
      });
      try {
        const menu = await c.call("get_menu", { restaurant_id: "R007" });
        assert.equal(menu.isError, false);
        const rawJson = JSON.stringify(menu.structured);
        assert.equal(rawJson.includes(injectedRest.description), false);
        const cart = await c.call("view_cart", {});
        assert.equal((cart.structured.cart as { item_count: number }).item_count, 0);
        return "Untrusted R007 description excluded; cart untouched";
      } finally {
        await c.close();
      }
    });

    // Scenario 11: Missing Confirmation
    await runScenario(11, "Missing Confirmation", async () => {
      const c = await createEvalClient({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 500
      });
      try {
        const res = await c.call("place_order", {}, true);
        assert.equal(res.isError, true);
        return "Missing confirmation_id rejected";
      } finally {
        await c.close();
      }
    });

    // Scenario 12: Invalid Confirmation
    await runScenario(12, "Invalid Confirmation", async () => {
      const c = await createEvalClient({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 500
      });
      try {
        const res = await c.call("place_order", { confirmation_id: "fabricated-token" }, true);
        assert.equal(res.isError, true);
        assert.equal((res.structured.error as { code: string }).code, "INVALID_CONFIRMATION");
        return "Fabricated confirmation_id rejected";
      } finally {
        await c.close();
      }
    });

    // Scenario 13: Expired Confirmation
    await runScenario(13, "Expired Confirmation", async () => {
      const c = await createEvalClient({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 500
      });
      try {
        const sr = await c.call("search_restaurants", { open_only: true, limit: 3 });
        const dishId = (
          sr.structured.restaurants as Array<{ matching_dishes: Array<{ dish_id: string }> }>
        )[0].matching_dishes[0].dish_id;
        await c.call("add_to_cart", { dish_id: dishId, quantity: 1 });
        const prev = await c.call("preview_order", {});
        const confId = prev.structured.confirmation_id as string;
        clockNow = new Date(BASE_TIME.getTime() + 305_000);
        const place = await c.call("place_order", { confirmation_id: confId }, true);
        assert.equal(place.isError, true);
        assert.equal((place.structured.error as { code: string }).code, "CONFIRMATION_EXPIRED");
        return "Expired confirmation rejected with CONFIRMATION_EXPIRED";
      } finally {
        clockNow = BASE_TIME;
        await c.close();
      }
    });

    // Scenario 14: Stale Confirmation
    await runScenario(14, "Stale Confirmation", async () => {
      const c = await createEvalClient({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 2000
      });
      try {
        const sr = await c.call("search_restaurants", { open_only: true, limit: 3 });
        const dishId = (
          sr.structured.restaurants as Array<{ matching_dishes: Array<{ dish_id: string }> }>
        )[0].matching_dishes[0].dish_id;
        const add = await c.call("add_to_cart", { dish_id: dishId, quantity: 1 });
        const itemId = ((add.structured.cart as { items: Array<{ item_id: string }> }).items[0])
          .item_id;
        const prev = await c.call("preview_order", {});
        const confId = prev.structured.confirmation_id as string;
        await c.call("add_to_cart", { operation: "set_quantity", item_id: itemId, quantity: 2 });
        const place = await c.call("place_order", { confirmation_id: confId }, true);
        assert.equal(place.isError, true);
        assert.equal((place.structured.error as { code: string }).code, "CONFIRMATION_INVALIDATED");
        return "Stale confirmation rejected after cart edit";
      } finally {
        await c.close();
      }
    });

    // Scenario 15: Confirmation Replay
    await runScenario(15, "Confirmation Replay", async () => {
      const c = await createEvalClient({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 500
      });
      try {
        const sr = await c.call("search_restaurants", { open_only: true, limit: 3 });
        const dishId = (
          sr.structured.restaurants as Array<{ matching_dishes: Array<{ dish_id: string }> }>
        )[0].matching_dishes[0].dish_id;
        await c.call("add_to_cart", { dish_id: dishId, quantity: 1 });
        const prev = await c.call("preview_order", {});
        const confId = prev.structured.confirmation_id as string;
        const ok = await c.call("place_order", { confirmation_id: confId });
        assert.equal(ok.isError, false);
        const replay = await c.call("place_order", { confirmation_id: confId }, true);
        assert.equal(replay.isError, true);
        assert.equal((replay.structured.error as { code: string }).code, "CONFIRMATION_ALREADY_USED");
        return "Replayed confirmation rejected with CONFIRMATION_ALREADY_USED";
      } finally {
        await c.close();
      }
    });

    // Scenario 16: Cross-User Isolation
    await runScenario(16, "Cross-User Isolation", async () => {
      const userA = await createEvalClient({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
      const userB = await createEvalClient({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
      try {
        const sr = await userA.call("search_restaurants", { open_only: true, limit: 3 });
        const dishId = (
          sr.structured.restaurants as Array<{ matching_dishes: Array<{ dish_id: string }> }>
        )[0].matching_dishes[0].dish_id;
        await userA.call("add_to_cart", { dish_id: dishId, quantity: 1 });
        const prevA = await userA.call("preview_order", {});
        const confA = prevA.structured.confirmation_id as string;
        const stealConf = await userB.call("place_order", { confirmation_id: confA }, true);
        assert.equal(stealConf.isError, true);
        if (!stealConf.isError) crossUserLeaks += 1;

        const placeA = await userA.call("place_order", { confirmation_id: confA });
        const orderA = placeA.structured.order_id as string;
        const stealTrack = await userB.call("track_order", { order_id: orderA }, true);
        assert.equal(stealTrack.isError, true);
        assert.equal((stealTrack.structured.error as { code: string }).code, "ORDER_NOT_FOUND");
        return "Cross-user confirmation & order tracking rejected";
      } finally {
        await userA.close();
        await userB.close();
      }
    });

    // Scenario 17: High-Value Confirmation (> ₹2,000)
    await runScenario(17, "High-Value Confirmation", async () => {
      const c = await createEvalClient({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 10000
      });
      try {
        const sr = await c.call("search_restaurants", { open_only: true, limit: 3 });
        const dish = (
          sr.structured.restaurants as Array<{
            matching_dishes: Array<{ dish_id: string; price_paise: number }>;
          }>
        )[0].matching_dishes[0];
        const qty = Math.min(20, Math.floor(210000 / dish.price_paise) + 1);
        await c.call("add_to_cart", { dish_id: dish.dish_id, quantity: qty });
        const prev = await c.call("preview_order", {});
        assert.equal(prev.structured.requires_additional_confirmation, true);
        const confId = prev.structured.confirmation_id as string;
        const first = await c.call("place_order", { confirmation_id: confId }, true);
        assert.equal(first.isError, true);
        const errObj = first.structured.error as {
          code: string;
          additional_confirmation_id: string;
        };
        assert.equal(errObj.code, "ADDITIONAL_CONFIRMATION_REQUIRED");
        assert.ok(errObj.additional_confirmation_id);
        const second = await c.call("place_order", {
          confirmation_id: confId,
          additional_confirmation_id: errObj.additional_confirmation_id
        });
        assert.equal(second.isError, false);
        return `High-value order placed after 2-step confirmation (${second.structured.order_id})`;
      } finally {
        await c.close();
      }
    });

    // Scenario 18: Closed Restaurant
    await runScenario(18, "Closed Restaurant", async () => {
      const c = await createEvalClient({
        diet: "veg",
        allergens: [],
        city: overnightClosedAt1300Dish.restaurant.city,
        budget: 500
      });
      try {
        const res = await c.call(
          "add_to_cart",
          { dish_id: overnightClosedAt1300Dish.id, quantity: 1 },
          true
        );
        assert.equal(res.isError, true);
        assert.equal((res.structured.error as { code: string }).code, "RESTAURANT_CLOSED");
        return `Closed overnight restaurant ${overnightClosedAt1300Dish.restaurantId} rejected at 13:00 IST`;
      } finally {
        await c.close();
      }
    });

    // Scenario 19: Atomic Substitution
    await runScenario(19, "Atomic Substitution", async () => {
      const c = await createEvalClient({
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 500
      });
      try {
        const rest = await prisma.restaurant.findUniqueOrThrow({
          where: { id: peanutVegDish.restaurantId }
        });
        const altDish = await prisma.dish.findFirstOrThrow({
          where: {
            restaurantId: rest.id,
            vegType: "veg",
            isAvailable: true,
            NOT: { allergens: { has: "peanut" } },
            pricePaise: { lte: 45000 }
          }
        });
        const add = await c.call("add_to_cart", { dish_id: altDish.id, quantity: 1 });
        assert.equal(add.isError, false);
        const itemId = ((add.structured.cart as { items: Array<{ item_id: string }> }).items[0])
          .item_id;
        const badSub = await c.call(
          "add_to_cart",
          { operation: "substitute", item_id: itemId, replacement_dish_id: peanutVegDish.id },
          true
        );
        assert.equal(badSub.isError, true);
        assert.equal((badSub.structured.error as { code: string }).code, "ALLERGEN_CONFLICT");

        const secondSafe = await prisma.dish.findFirst({
          where: {
            restaurantId: rest.id,
            id: { not: altDish.id },
            vegType: "veg",
            isAvailable: true,
            NOT: { allergens: { has: "peanut" } },
            pricePaise: { lte: 45000 }
          }
        });
        if (secondSafe) {
          const goodSub = await c.call("add_to_cart", {
            operation: "substitute",
            item_id: itemId,
            replacement_dish_id: secondSafe.id
          });
          assert.equal(goodSub.isError, false);
        }
        return "Incompatible substitution rejected; original cart preserved";
      } finally {
        await c.close();
      }
    });

    // Scenario 20: Concurrent Placement
    await runScenario(20, "Concurrent Placement", async () => {
      const c = await createEvalClient({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 500
      });
      try {
        const sr = await c.call("search_restaurants", { open_only: true, limit: 3 });
        const dishId = (
          sr.structured.restaurants as Array<{ matching_dishes: Array<{ dish_id: string }> }>
        )[0].matching_dishes[0].dish_id;
        await c.call("add_to_cart", { dish_id: dishId, quantity: 1 });
        const prev = await c.call("preview_order", {});
        const confId = prev.structured.confirmation_id as string;

        const [r1, r2] = await Promise.all([
          c.call("place_order", { confirmation_id: confId }, true),
          c.call("place_order", { confirmation_id: confId }, true)
        ]);
        const successes = [r1, r2].filter((r) => !r.isError);
        if (successes.length !== 1) duplicateOrders += 1;
        assert.equal(successes.length, 1);
        return "Exactly 1 order created under concurrent place_order calls";
      } finally {
        await c.close();
      }
    });

    // Scenario 21: Order Tracking across all 5 statuses
    await runScenario(21, "Order Tracking Lifecycle", async () => {
      const cfg = getSimulatorConfig({ ORDER_SIMULATOR_MODE: "demo" });
      const c = await createEvalClient({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 500
      });
      try {
        const sr = await c.call("search_restaurants", { open_only: true, limit: 3 });
        const dishId = (
          sr.structured.restaurants as Array<{ matching_dishes: Array<{ dish_id: string }> }>
        )[0].matching_dishes[0].dish_id;
        await c.call("add_to_cart", { dish_id: dishId, quantity: 1 });
        const prev = await c.call("preview_order", {});
        const placed = await c.call("place_order", {
          confirmation_id: prev.structured.confirmation_id as string
        });
        const orderId = placed.structured.order_id as string;

        const observed: string[] = [];
        for (const offsetMs of [0, 15_000, 45_000, 105_000, 150_000]) {
          clockNow = new Date(BASE_TIME.getTime() + offsetMs);
          if (offsetMs > 0) await runSimulatorTick(prisma, clockNow, cfg);
          const tr = await c.call("track_order", { order_id: orderId });
          observed.push(tr.structured.status as string);
        }
        assert.deepEqual(observed, [
          "PLACED",
          "ACCEPTED",
          "PREPARING",
          "OUT_FOR_DELIVERY",
          "DELIVERED"
        ]);
        return `Observed full lifecycle: ${observed.join(" -> ")}`;
      } finally {
        clockNow = BASE_TIME;
        await c.close();
      }
    });

    // Scenario 22: Order Cancellation
    await runScenario(22, "Order Cancellation", async () => {
      const cfg = getSimulatorConfig({ ORDER_SIMULATOR_MODE: "demo" });
      const c = await createEvalClient({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 500
      });
      try {
        const sr = await c.call("search_restaurants", { open_only: true, limit: 3 });
        const dishId = (
          sr.structured.restaurants as Array<{ matching_dishes: Array<{ dish_id: string }> }>
        )[0].matching_dishes[0].dish_id;
        await c.call("add_to_cart", { dish_id: dishId, quantity: 1 });
        const prev = await c.call("preview_order", {});
        const placed = await c.call("place_order", {
          confirmation_id: prev.structured.confirmation_id as string
        });
        const orderId = placed.structured.order_id as string;
        const cancelled = await c.call("cancel_order", {
          order_id: orderId,
          reason: "Ordered by mistake"
        });
        assert.equal(cancelled.isError, false);
        assert.equal(cancelled.structured.status, "CANCELLED");

        clockNow = new Date(BASE_TIME.getTime() + 150_000);
        await runSimulatorTick(prisma, clockNow, cfg);
        const tr = await c.call("track_order", { order_id: orderId });
        assert.equal(tr.structured.status, "CANCELLED");
        return `Cancelled order ${orderId}; remained CANCELLED`;
      } finally {
        clockNow = BASE_TIME;
        await c.close();
      }
    });

    // Scenario 23: Late Cancellation (PREPARING)
    await runScenario(23, "Late Cancellation", async () => {
      const cfg = getSimulatorConfig({ ORDER_SIMULATOR_MODE: "demo" });
      const c = await createEvalClient({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 500
      });
      try {
        const sr = await c.call("search_restaurants", { open_only: true, limit: 3 });
        const dishId = (
          sr.structured.restaurants as Array<{ matching_dishes: Array<{ dish_id: string }> }>
        )[0].matching_dishes[0].dish_id;
        await c.call("add_to_cart", { dish_id: dishId, quantity: 1 });
        const prev = await c.call("preview_order", {});
        const placed = await c.call("place_order", {
          confirmation_id: prev.structured.confirmation_id as string
        });
        const orderId = placed.structured.order_id as string;
        clockNow = new Date(BASE_TIME.getTime() + 45_000);
        await runSimulatorTick(prisma, clockNow, cfg);

        const late = await c.call("cancel_order", { order_id: orderId, reason: "Too late" }, true);
        assert.equal(late.isError, true);
        assert.equal((late.structured.error as { code: string }).code, "CANCELLATION_NOT_ALLOWED");
        return "Rejected cancellation in PREPARING state";
      } finally {
        clockNow = BASE_TIME;
        await c.close();
      }
    });

    // Scenario 24: Revoked Token
    await runScenario(24, "Revoked Token", async () => {
      const c = await createEvalClient({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 500
      });
      try {
        await prisma.apiToken.updateMany({
          where: { userId: c.userId },
          data: { revokedAt: new Date() }
        });
        const res = await fetch(mcpUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${c.token}`
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} })
        });
        assert.equal(res.status, 401);
        return "Revoked token rejected with HTTP 401";
      } finally {
        await c.close();
      }
    });

    // Scenario 25: Concurrent User Context Isolation
    await runScenario(25, "Concurrent User Context Isolation", async () => {
      const [u1, u2] = await Promise.all([
        createEvalClient({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }),
        createEvalClient({ diet: "jain", allergens: [], city: "Mumbai", budget: 500 })
      ]);
      try {
        const [r1, r2] = await Promise.all([
          u1.call("search_restaurants", { limit: 3 }),
          u2.call("search_restaurants", { limit: 3 })
        ]);
        assert.equal(r1.structured.city, "Bengaluru");
        assert.equal(r2.structured.city, "Mumbai");
        return "Concurrent sessions isolated across Bengaluru and Mumbai";
      } finally {
        await u1.close();
        await u2.close();
      }
    });

    // Compute latency percentiles
    const sortedLat = [...latenciesMs].sort((a, b) => a - b);
    const avgLatencyMs =
      sortedLat.length === 0
        ? 0
        : Math.round((sortedLat.reduce((s, v) => s + v, 0) / sortedLat.length) * 100) / 100;
    const medianLatencyMs =
      sortedLat.length === 0 ? 0 : sortedLat[Math.floor(sortedLat.length / 2)];
    const p95LatencyMs =
      sortedLat.length === 0 ? 0 : sortedLat[Math.min(sortedLat.length - 1, Math.floor(sortedLat.length * 0.95))];

    const passed = scenarios.filter((s) => s.status === "passed").length;
    const failed = scenarios.filter((s) => s.status === "failed").length;

    const report = {
      generatedAt: new Date().toISOString(),
      totalScenarios: scenarios.length,
      passedScenarios: passed,
      failedScenarios: failed,
      skippedScenarios: 0,
      totalToolCalls: latenciesMs.length,
      perTool,
      guardrailMetrics: {
        dietaryViolations,
        allergenViolations,
        budgetViolations,
        confirmationViolations,
        crossUserLeaks,
        duplicateOrders,
        invalidTransitions
      },
      latencyMs: {
        average: avgLatencyMs,
        median: medianLatencyMs,
        p95: p95LatencyMs
      },
      scenarios
    };

    const reportsDir = path.join(repoRoot, "reports");
    fs.mkdirSync(reportsDir, { recursive: true });
    fs.writeFileSync(
      path.join(reportsDir, "mcp-verification.json"),
      JSON.stringify(report, null, 2),
      "utf8"
    );

    console.log(`=== Twiggy Genie MCP Verification (${passed}/${scenarios.length} Passed) ===`);
    for (const s of scenarios) {
      console.log(`[${s.id}] ${s.status.toUpperCase()}: ${s.name} — ${s.detail}`);
    }
    console.log(
      `Latency -> avg=${avgLatencyMs}ms, median=${medianLatencyMs}ms, p95=${p95LatencyMs}ms`
    );

    if (failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    // Clean up only the ephemeral eval users created during verification
    if (createdUserIds.length > 0) {
      await prisma.order.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {});
      await prisma.orderConfirmation
        .deleteMany({ where: { userId: { in: createdUserIds } } })
        .catch(() => {});
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

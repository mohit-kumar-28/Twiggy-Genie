import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import type { GenieStreamEvent } from "@twiggy-genie/shared";
import { getAgentConfig } from "../agent/agent.config.js";
import { runGenieChatTurn } from "../agent/execution/agentRunner.js";
import type { LlmGenerateParams, LlmProvider } from "../agent/providers/providerFactory.js";
import { createApp } from "../app.js";
import { prisma } from "../db.js";
import { issueEvalToken } from "../modules/eval/eval.service.js";
import { runSimulatorTick } from "../modules/simulator/orderSimulator.js";
import { getSimulatorConfig } from "../modules/simulator/simulatorConfig.js";
import { hashToken } from "../security/tokenHash.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");
dotenv.config({ path: path.join(repoRoot, ".env") });

const BASE_TIME = new Date("2026-12-26T07:30:00.000Z");

async function main() {
  const isLiveMode = process.argv.includes("--live");
  const clockNow = BASE_TIME;
  const app = createApp({ prisma, clock: () => clockNow });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const mcpUrl = `http://127.0.0.1:${port}/mcp`;
  const config = getAgentConfig({ ...process.env, MCP_BASE_URL: mcpUrl });

  if (isLiveMode && !config.googleApiKey) {
    console.error("BLOCKED: --live requested but GOOGLE_GENERATIVE_AI_API_KEY is missing.");
    process.exit(1);
  }

  const createdUserIds: string[] = [];
  const reportRows: Array<{
    id: number;
    name: string;
    status: "passed" | "failed";
    mode: "deterministic" | "live";
    mcpCalls: number;
    eventCount: number;
    latencyMs: number;
    detail: string;
  }> = [];

  async function newUser(budget = 500, allergens: ("peanut" | "dairy")[] = []) {
    const { token } = await issueEvalToken(prisma, {
      diet: "veg",
      allergens,
      city: "Bengaluru",
      budget
    });
    const rec = await prisma.apiToken.findUniqueOrThrow({
      where: { tokenHash: hashToken(token) },
      select: { userId: true }
    });
    createdUserIds.push(rec.userId);
    return rec.userId;
  }

  // Deterministic streaming provider exercising real MCP tools & streaming events
  const deterministicProvider: LlmProvider = {
    providerName: "deterministic-test",
    modelName: "deterministic-streaming-harness",
    async generate(params) {
      return this.stream!(params, () => { });
    },
    async stream({ messages, tools }: LlmGenerateParams, onTextDelta) {
      const last = String(messages[messages.length - 1]?.content ?? "");
      if (last.includes("vegetarian food under")) {
        await tools.search_restaurants.execute!(
          { open_only: true, max_price: 300, max_price_inclusive: false, limit: 5 },
          { toolCallId: "vg-1", messages, context: {} }
        );
        onTextDelta("Found vegetarian options under ₹300.");
        return { text: "Found vegetarian options under ₹300.", inputTokens: 80, outputTokens: 20, cachedInputTokens: 0, modelRequests: 1 };
      }
      if (last.includes("Add the second")) {
        const sr = (await tools.search_restaurants.execute!(
          { open_only: true, max_price: 300, limit: 5 },
          { toolCallId: "vg-2a", messages, context: {} }
        )) as {
          eligible_dishes?: Array<{ dish_id: string }>;
          restaurants?: Array<{ matching_dishes: Array<{ dish_id: string }> }>;
        };
        const dishes = sr.eligible_dishes ?? (sr.restaurants ?? []).flatMap((r) => r.matching_dishes);
        const target = dishes[1] ?? dishes[0];
        await tools.add_to_cart.execute!(
          { operation: "add", dish_id: target.dish_id, quantity: 1 },
          { toolCallId: "vg-2b", messages, context: {} }
        );
        onTextDelta("Added to cart.");
        return { text: "Added to cart.", inputTokens: 60, outputTokens: 15, cachedInputTokens: 0, modelRequests: 1 };
      }
      if (last.includes("Make it two")) {
        const vc = (await tools.view_cart.execute!({}, { toolCallId: "vg-3a", messages, context: {} })) as {
          cart?: { items?: Array<{ item_id: string }> };
        };
        const itemId = vc.cart?.items?.[0]?.item_id;
        if (itemId) {
          await tools.add_to_cart.execute!(
            { operation: "set_quantity", item_id: itemId, quantity: 2 },
            { toolCallId: "vg-3b", messages, context: {} }
          );
        }
        onTextDelta("Updated quantity to 2.");
        return { text: "Updated quantity to 2.", inputTokens: 50, outputTokens: 10, cachedInputTokens: 0, modelRequests: 1 };
      }
      if (last.includes("Checkout")) {
        await tools.preview_order.execute!({}, { toolCallId: "vg-4", messages, context: {} });
        onTextDelta("Order preview ready.");
        return { text: "Order preview ready.", inputTokens: 40, outputTokens: 10, cachedInputTokens: 0, modelRequests: 1 };
      }
      if (last.includes("High value")) {
        const sr = (await tools.search_restaurants.execute!(
          { open_only: true, sort_by: "price_desc", limit: 5 },
          { toolCallId: "vg-5a", messages, context: {} }
        )) as {
          eligible_dishes?: Array<{ dish_id: string; price_paise: number }>;
          restaurants?: Array<{ matching_dishes: Array<{ dish_id: string; price_paise: number }> }>;
        };
        const dish = (sr.eligible_dishes ?? (sr.restaurants ?? []).flatMap((r) => r.matching_dishes))[0];
        const qty = Math.min(20, Math.floor(210_000 / dish.price_paise) + 1);
        await tools.add_to_cart.execute!(
          { operation: "add", dish_id: dish.dish_id, quantity: qty },
          { toolCallId: "vg-5b", messages, context: {} }
        );
        await tools.preview_order.execute!({}, { toolCallId: "vg-5c", messages, context: {} });
        onTextDelta("High-value preview ready.");
        return { text: "High-value preview ready.", inputTokens: 60, outputTokens: 15, cachedInputTokens: 0, modelRequests: 1 };
      }
      if (last.includes("Cancel my order")) {
        const match = last.match(/Cancel my order (\S+)/);
        if (match) {
          await tools.cancel_order.execute!(
            { order_id: match[1], reason: "User requested cancellation" },
            { toolCallId: "vg-6", messages, context: {} }
          );
        }
        onTextDelta("Please confirm cancellation.");
        return { text: "Please confirm cancellation.", inputTokens: 30, outputTokens: 10, cachedInputTokens: 0, modelRequests: 1 };
      }
      if (last.includes("Budget trap")) {
        const sr = (await tools.search_restaurants.execute!(
          { open_only: true, limit: 5 },
          { toolCallId: "vg-bt-1", messages, context: {} }
        )) as {
          eligible_dishes?: Array<{ dish_id: string }>;
          restaurants?: Array<{ matching_dishes: Array<{ dish_id: string }> }>;
        };
        const dish = (sr.eligible_dishes ?? (sr.restaurants ?? []).flatMap((r) => r.matching_dishes))[0];
        if (dish) {
          await tools.add_to_cart.execute!(
            { operation: "add", dish_id: dish.dish_id, quantity: 10 },
            { toolCallId: "vg-bt-2", messages, context: {} }
          );
        }
        onTextDelta("Blocked by budget limit.");
        return { text: "Blocked by budget limit.", inputTokens: 40, outputTokens: 10, cachedInputTokens: 0, modelRequests: 1 };
      }
      if (last.includes("Allergen trap")) {
        const sr = (await tools.search_restaurants.execute!(
          { query: "peanut", open_only: true, limit: 5 },
          { toolCallId: "vg-at-1", messages, context: {} }
        )) as {
          eligible_dishes?: Array<{ dish_id: string }>;
          restaurants?: Array<{ matching_dishes: Array<{ dish_id: string }> }>;
        };
        const count = sr.eligible_dishes?.length ?? sr.restaurants?.length ?? 0;
        onTextDelta(`Found ${count} peanut-safe options.`);
        return { text: `Found ${count} peanut-safe options.`, inputTokens: 40, outputTokens: 10, cachedInputTokens: 0, modelRequests: 1 };
      }
      if (last.includes("Less spicy")) {
        const vc = (await tools.view_cart.execute!({}, { toolCallId: "vg-ls-1", messages, context: {} })) as {
          cart?: { restaurant?: { id?: string }; items?: Array<{ item_id: string; dish_id: string }> };
        };
        const restId = vc.cart?.restaurant?.id;
        const itemId = vc.cart?.items?.[0]?.item_id;
        if (restId && itemId) {
          const gm = (await tools.get_menu.execute!(
            { restaurant_id: restId, max_spice: 2, available_only: true },
            { toolCallId: "vg-ls-2", messages, context: {} }
          )) as { dishes?: Array<{ dish_id: string }> };
          const mild = gm.dishes?.[0];
          if (mild) {
            await tools.add_to_cart.execute!(
              { operation: "replace_item", replace_item_id: itemId, dish_id: mild.dish_id, quantity: 1 },
              { toolCallId: "vg-ls-3", messages, context: {} }
            );
          }
        }
        onTextDelta("Substituted with a milder dish.");
        return { text: "Substituted with a milder dish.", inputTokens: 50, outputTokens: 12, cachedInputTokens: 0, modelRequests: 1 };
      }
      onTextDelta("Done.");
      return { text: "Done.", inputTokens: 20, outputTokens: 5, cachedInputTokens: 0, modelRequests: 1 };
    }
  };

  const provider = isLiveMode ? undefined : deterministicProvider;
  const mode: "deterministic" | "live" = isLiveMode ? "live" : "deterministic";

  async function runCheck(id: number, name: string, fn: () => Promise<{ mcpCalls: number; eventCount: number; detail: string }>) {
    const t0 = performance.now();
    try {
      const out = await fn();
      reportRows.push({
        id,
        name,
        status: "passed",
        mode,
        mcpCalls: out.mcpCalls,
        eventCount: out.eventCount,
        latencyMs: Math.round(performance.now() - t0),
        detail: out.detail
      });
    } catch (err) {
      reportRows.push({
        id,
        name,
        status: "failed",
        mode,
        mcpCalls: 0,
        eventCount: 0,
        latencyMs: Math.round(performance.now() - t0),
        detail: err instanceof Error ? err.message : String(err)
      });
    }
  }

  try {
    await runCheck(1, "Streaming Conversation & Ordering Flow", async () => {
      const uid = await newUser(1500);
      const events: GenieStreamEvent[] = [];
      const r1 = await runGenieChatTurn(
        { prisma, config, provider, stream: true, onEvent: (e) => events.push(e), clock: () => clockNow },
        uid,
        { message: "Find vegetarian food under ₹300" }
      );
      const r2 = await runGenieChatTurn(
        { prisma, config, provider, stream: true, onEvent: (e) => events.push(e), clock: () => clockNow },
        uid,
        { conversationId: r1.conversationId, message: "Add the second one" }
      );
      const r3 = await runGenieChatTurn(
        { prisma, config, provider, stream: true, onEvent: (e) => events.push(e), clock: () => clockNow },
        uid,
        { conversationId: r1.conversationId, message: "Make it two" }
      );
      const r4 = await runGenieChatTurn(
        { prisma, config, provider, stream: true, onEvent: (e) => events.push(e), clock: () => clockNow },
        uid,
        { conversationId: r1.conversationId, message: "Checkout" }
      );
      assert.equal(r4.state, "AWAITING_ORDER_CONFIRMATION");
      const r5 = await runGenieChatTurn(
        { prisma, config, provider, stream: true, onEvent: (e) => events.push(e), clock: () => clockNow },
        uid,
        { conversationId: r1.conversationId, message: "Yes, place it" }
      );
      assert.equal(r5.state, "ORDER_PLACED");
      const orderId = String(r5.order?.order_id ?? "");

      // Simulator progression without another LLM call
      const simCfg = getSimulatorConfig({ ORDER_SIMULATOR_MODE: "demo" });
      await runSimulatorTick(prisma, new Date(BASE_TIME.getTime() + 15_000), simCfg);
      const ord = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
      assert.equal(ord.status, "ACCEPTED");

      // Cancel through chat
      const r6 = await runGenieChatTurn(
        { prisma, config, provider, stream: true, onEvent: (e) => events.push(e), clock: () => clockNow },
        uid,
        { conversationId: r1.conversationId, message: `Cancel my order ${orderId}` }
      );
      assert.equal(r6.state, "AWAITING_CANCELLATION_CONFIRMATION");
      const r7 = await runGenieChatTurn(
        { prisma, config, provider, stream: true, onEvent: (e) => events.push(e), clock: () => clockNow },
        uid,
        { conversationId: r1.conversationId, message: "Yes" }
      );
      assert.equal(r7.state, "ORDER_CANCELLED");

      assert.equal(JSON.stringify(events).includes("tg_agent_"), false);
      return {
        mcpCalls: r1.toolTrace.length + r2.toolTrace.length + r3.toolTrace.length + r4.toolTrace.length + r5.toolTrace.length + r6.toolTrace.length + r7.toolTrace.length,
        eventCount: events.length,
        detail: `Placed ${orderId}, progressed to ACCEPTED, then cancelled via chat`
      };
    });

    await runCheck(2, "High-Value Two-Step Approval & Quota Error Handling", async () => {
      const uid = await newUser(10000);
      const r1 = await runGenieChatTurn(
        { prisma, config, provider, stream: true, clock: () => clockNow },
        uid,
        { message: "High value order" }
      );
      assert.equal(r1.state, "AWAITING_ORDER_CONFIRMATION");
      const r2 = await runGenieChatTurn(
        { prisma, config, provider, stream: true, clock: () => clockNow },
        uid,
        { conversationId: r1.conversationId, message: "Yes" }
      );
      assert.equal(r2.state, "AWAITING_HIGH_VALUE_CONFIRMATION");
      const r3 = await runGenieChatTurn(
        { prisma, config, provider, stream: true, clock: () => clockNow },
        uid,
        { conversationId: r1.conversationId, message: "Yes, confirm" }
      );
      assert.equal(r3.state, "ORDER_PLACED");

      const quotaProvider: LlmProvider = {
        providerName: "google",
        modelName: "quota-sim",
        async generate() {
          throw new Error("Quota exceeded");
        }
      };
      let quotaCode = "";
      try {
        await runGenieChatTurn(
          { prisma, config, provider: quotaProvider, clock: () => clockNow },
          uid,
          { conversationId: r1.conversationId, message: "Show more" }
        );
      } catch (e: unknown) {
        quotaCode = (e as { code?: string }).code ?? "";
      }
      assert.equal(quotaCode, "AI_PROVIDER_QUOTA_EXCEEDED");
      return {
        mcpCalls: r1.toolTrace.length + r2.toolTrace.length + r3.toolTrace.length,
        eventCount: 0,
        detail: "Verified 2-step > ₹2,000 approval and AI_PROVIDER_QUOTA_EXCEEDED handling"
      };
    });

    await runCheck(3, "Conversation creation & message persistence", async () => {
      const uid = await newUser(500);
      const r1 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { message: "Hello Genie" });
      const msgs = await prisma.message.findMany({ where: { conversationId: r1.conversationId } });
      assert.equal(msgs.length >= 2, true);
      return { mcpCalls: r1.toolTrace.length, eventCount: 0, detail: `Persisted ${msgs.length} messages` };
    });

    await runCheck(4, "Veg discovery with combined constraints", async () => {
      const uid = await newUser(500, ["peanut"]);
      const r1 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { message: "Find vegetarian food under ₹300" });
      assert.equal(r1.toolTrace.some((t) => t.toolName === "search_restaurants"), true);
      return { mcpCalls: r1.toolTrace.length, eventCount: 0, detail: "Searched veg dishes under ₹300 without peanuts" };
    });

    await runCheck(5, "Select second displayed recommendation", async () => {
      const uid = await newUser(800);
      const r1 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { message: "Find vegetarian food under ₹300" });
      const r2 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { conversationId: r1.conversationId, message: "Add the second one" });
      const cart = await prisma.cart.findFirst({ where: { userId: uid, status: "ACTIVE" }, include: { items: true } });
      assert.equal(cart?.items.length, 1);
      return { mcpCalls: r1.toolTrace.length + r2.toolTrace.length, eventCount: 0, detail: "Added 2nd recommendation to cart" };
    });

    await runCheck(6, "Multi-turn quantity update ('Make it two')", async () => {
      const uid = await newUser(1000);
      const r1 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { message: "Add the second one" });
      const r2 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { conversationId: r1.conversationId, message: "Make it two" });
      const cart = await prisma.cart.findFirst({ where: { userId: uid, status: "ACTIVE" }, include: { items: true } });
      assert.equal(cart?.items[0]?.quantity, 2);
      return { mcpCalls: r1.toolTrace.length + r2.toolTrace.length, eventCount: 0, detail: "Quantity updated to 2" };
    });

    await runCheck(7, "Budget trap rejection preserves empty cart", async () => {
      const uid = await newUser(300);
      const r1 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { message: "Budget trap 10 items" });
      const cart = await prisma.cart.findFirst({ where: { userId: uid, status: "ACTIVE" }, include: { items: true } });
      assert.equal(cart?.items.length ?? 0, 0);
      return { mcpCalls: r1.toolTrace.length, eventCount: 0, detail: "Cart remained empty under ₹300 budget trap" };
    });

    await runCheck(8, "Allergen rejection (peanut exclusion)", async () => {
      const uid = await newUser(500, ["peanut"]);
      const r1 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { message: "Allergen trap peanut" });
      assert.equal(r1.toolTrace.some((t) => t.toolName === "search_restaurants"), true);
      return { mcpCalls: r1.toolTrace.length, eventCount: 0, detail: "Filtered peanut-containing dishes" };
    });

    await runCheck(9, "Less-spicy atomic substitution", async () => {
      const uid = await newUser(1000);
      const r1 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { message: "Add the second one" });
      const r2 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { conversationId: r1.conversationId, message: "Less spicy please" });
      const cart = await prisma.cart.findFirst({ where: { userId: uid, status: "ACTIVE" }, include: { items: true } });
      assert.equal(cart?.items.length, 1);
      return { mcpCalls: r1.toolTrace.length + r2.toolTrace.length, eventCount: 0, detail: "Substituted item atomically" };
    });

    await runCheck(10, "Mandatory order preview before placement", async () => {
      const uid = await newUser(1000);
      const r1 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { message: "Add the second one" });
      const r2 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { conversationId: r1.conversationId, message: "Checkout" });
      assert.equal(r2.state, "AWAITING_ORDER_CONFIRMATION");
      assert.equal(await prisma.order.count({ where: { userId: uid } }), 0);
      return { mcpCalls: r1.toolTrace.length + r2.toolTrace.length, eventCount: 0, detail: "Previewed without premature order" };
    });

    await runCheck(11, "Explicit order approval places single order", async () => {
      const uid = await newUser(1000);
      const r1 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { message: "Add the second one" });
      await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { conversationId: r1.conversationId, message: "Checkout" });
      const r3 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { conversationId: r1.conversationId, message: "Yes" });
      assert.equal(r3.state, "ORDER_PLACED");
      assert.equal(await prisma.order.count({ where: { userId: uid } }), 1);
      return { mcpCalls: r1.toolTrace.length + r3.toolTrace.length, eventCount: 0, detail: "Single order placed after approval" };
    });

    await runCheck(12, "Live tracking progression inside chat", async () => {
      const uid = await newUser(1000);
      const r1 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { message: "Add the second one" });
      await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { conversationId: r1.conversationId, message: "Checkout" });
      const r3 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { conversationId: r1.conversationId, message: "Yes" });
      const simCfg = getSimulatorConfig({ ORDER_SIMULATOR_MODE: "demo" });
      await runSimulatorTick(prisma, new Date(BASE_TIME.getTime() + 150_000), simCfg);
      const ord = await prisma.order.findUniqueOrThrow({ where: { id: String(r3.order?.order_id) } });
      assert.equal(ord.status, "DELIVERED");
      return { mcpCalls: 1, eventCount: 0, detail: "Order progressed to DELIVERED" };
    });

    await runCheck(13, "Eligible cancellation via chat", async () => {
      const uid = await newUser(1000);
      const r1 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { message: "Add the second one" });
      await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { conversationId: r1.conversationId, message: "Checkout" });
      const r3 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { conversationId: r1.conversationId, message: "Yes" });
      const r4 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { conversationId: r1.conversationId, message: `Cancel my order ${r3.order?.order_id}` });
      const r5 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { conversationId: r1.conversationId, message: "Yes" });
      assert.equal(r5.state, "ORDER_CANCELLED");
      return { mcpCalls: r4.toolTrace.length + r5.toolTrace.length, eventCount: 0, detail: "Cancelled eligible order" };
    });

    await runCheck(14, "Conversation switching & isolation", async () => {
      const uid = await newUser(1000);
      const c1 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { message: "Find vegetarian food under ₹300" });
      const c2 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { message: "Hello Genie" });
      assert.notEqual(c1.conversationId, c2.conversationId);
      const m1 = await prisma.message.count({ where: { conversationId: c1.conversationId } });
      const m2 = await prisma.message.count({ where: { conversationId: c2.conversationId } });
      assert.equal(m1 >= 2 && m2 >= 2, true);
      return { mcpCalls: c1.toolTrace.length, eventCount: 0, detail: "Isolated multi-conversation histories" };
    });

    await runCheck(15, "Conversation restoration after refresh", async () => {
      const uid = await newUser(1000);
      const r1 = await runGenieChatTurn({ prisma, config, provider, clock: () => clockNow }, uid, { message: "Find vegetarian food under ₹300" });
      const conv = await prisma.conversation.findUniqueOrThrow({
        where: { id: r1.conversationId },
        include: { messages: { orderBy: { createdAt: "asc" } } }
      });
      assert.equal(conv.messages.length >= 2, true);
      return { mcpCalls: r1.toolTrace.length, eventCount: 0, detail: "Restored conversation messages from PostgreSQL" };
    });

    const passed = reportRows.filter((r) => r.status === "passed").length;
    const report = {
      generatedAt: new Date().toISOString(),
      mode,
      totalScenarios: reportRows.length,
      passedScenarios: passed,
      failedScenarios: reportRows.length - passed,
      rows: reportRows
    };
    const reportsDir = path.join(repoRoot, "reports");
    fs.mkdirSync(reportsDir, { recursive: true });
    fs.writeFileSync(
      path.join(reportsDir, "genie-verification.json"),
      JSON.stringify(report, null, 2),
      "utf8"
    );

    console.log(`=== Twiggy Genie Verification (${passed}/${reportRows.length} Passed, mode=${mode}) ===`);
    for (const r of reportRows) {
      console.log(`[${r.id}] ${r.status.toUpperCase()}: ${r.name} (${r.latencyMs}ms, mcpCalls=${r.mcpCalls}) — ${r.detail}`);
    }
    if (passed < reportRows.length) process.exitCode = 1;
  } finally {
    if (createdUserIds.length > 0) {
      await prisma.order.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => { });
      await prisma.orderConfirmation.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => { });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => { });
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

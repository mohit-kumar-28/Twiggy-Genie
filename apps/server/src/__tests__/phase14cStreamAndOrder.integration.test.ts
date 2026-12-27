import http from "node:http";
import type { PrismaClient } from "@prisma/client";
import type { GenieStreamEvent } from "@twiggy-genie/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getAgentConfig } from "../agent/agent.config.js";
import { runGenieChatTurn } from "../agent/execution/agentRunner.js";
import type { LlmGenerateParams, LlmProvider } from "../agent/providers/providerFactory.js";
import { createApp } from "../app.js";
import { issueEvalToken } from "../modules/eval/eval.service.js";
import { hashToken } from "../security/tokenHash.js";
import { createTestPrismaClient } from "./testDb.js";

const BASE_TIME = new Date("2026-12-24T13:00:00+05:30");

describe("Phase 14C: Safe Streaming Buffer & Intent #3/#5 End-to-End Integration", () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createApp>;
  let server: http.Server;
  let mcpUrl: string;

  beforeAll(async () => {
    prisma = createTestPrismaClient();
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE order_status_history, order_items, orders, order_confirmations, cart_items, carts, messages, conversations, api_tokens, sessions, addresses, user_profiles, users, dishes, restaurants CASCADE`
    );

    await prisma.restaurant.create({
      data: {
        id: "R14C1",
        name: "Royal Saffron",
        city: "Pune",
        cuisine: "North Indian",
        description: "Open Indian kitchen.",
        lat: 18.5204,
        lng: 73.8567,
        rating: 4.6,
        openHours: "10:00-23:00",
        closingHours: "23:00",
        isOvernight: false,
        isOpen: true,
        priceBand: 2,
        dishes: {
          create: [
            {
              id: "D14C1",
              name: "Paneer Biryani",
              category: "Biryani",
              vegType: "veg",
              jainFriendly: false,
              spiceLevel: 3,
              allergens: ["dairy"],
              pricePaise: 25000,
              prepMinutes: 20,
              rating: 4.7,
              isAvailable: true
            }
          ]
        }
      }
    });

    app = createApp({ prisma, clock: () => BASE_TIME });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;
    mcpUrl = `http://127.0.0.1:${port}/mcp`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  });

  it("never streams split unsafe 'crab' deltas to browser or persists unsafe text (Intent #3 reproduction)", async () => {
    const { token } = await issueEvalToken(prisma, {
      diet: "nonveg",
      allergens: ["shellfish"],
      city: "Pune",
      budget: 500
    });
    const tok = await prisma.apiToken.findUniqueOrThrow({
      where: { tokenHash: hashToken(token) },
      select: { userId: true }
    });

    const unsafeCrabProvider: LlmProvider = {
      providerName: "test-unsafe",
      modelName: "test-unsafe-stream",
      async generate(params) {
        return this.stream!(params, () => {});
      },
      async stream(_params: LlmGenerateParams, onDelta) {
        const chunks = [
          "I see you have a shellfish allergy. ",
          "Would you like a non-shellfish seafood curry (like fish or cr",
          "ab)?"
        ];
        for (const c of chunks) onDelta(c);
        return {
          text: chunks.join(""),
          inputTokens: 100,
          outputTokens: 30,
          cachedInputTokens: 0,
          modelRequests: 1
        };
      }
    };

    const events: GenieStreamEvent[] = [];
    const res = await runGenieChatTurn(
      {
        prisma,
        config: getAgentConfig({ ...process.env, MCP_BASE_URL: mcpUrl }),
        provider: unsafeCrabProvider,
        clock: () => BASE_TIME,
        stream: true,
        onEvent: (ev) => events.push(ev)
      },
      tok.userId,
      { message: "I want prawn curry" }
    );

    const streamedText = events
      .filter((e) => e.type === "assistant.text.delta" || e.type === "assistant.text.completed")
      .map((e) => String(e.data.text ?? ""))
      .join(" ");

    expect(streamedText.toLowerCase()).not.toContain("crab");
    expect(res.message.content.toLowerCase()).not.toContain("crab");
    const dbMsgs = await prisma.message.findMany({ where: { conversationId: res.conversationId } });
    expect(dbMsgs.some((m) => m.content.toLowerCase().includes("crab"))).toBe(false);
  });

  it("enforces budget under ₹400 for qty=10 and completes 2-step high-value flow above ₹2,000 when budget permits (Intent #5)", async () => {
    // A. Budget ₹400 rejects qty=10 even if LLM omits add_to_cart
    const lowTok = await issueEvalToken(prisma, {
      diet: "veg",
      allergens: [],
      city: "Pune",
      budget: 400
    });
    const lowUser = await prisma.apiToken.findUniqueOrThrow({
      where: { tokenHash: hashToken(lowTok.token) },
      select: { userId: true }
    });

    const searchOnlyProvider: LlmProvider = {
      providerName: "test-hq",
      modelName: "test-hq",
      async generate({ tools, messages }) {
        await tools.search_restaurants.execute!(
          { query: "paneer biryani", open_only: true, limit: 5 },
          { toolCallId: "t-hq", messages, context: {} }
        );
        return {
          text: "Here is Paneer Biryani for ₹250.",
          inputTokens: 80,
          outputTokens: 20,
          cachedInputTokens: 0,
          modelRequests: 1
        };
      }
    };

    const cfg = getAgentConfig({ ...process.env, MCP_BASE_URL: mcpUrl });
    const lowRes = await runGenieChatTurn(
      { prisma, config: cfg, provider: searchOnlyProvider, clock: () => BASE_TIME },
      lowUser.userId,
      { message: "order 10 paneer biryanis for the office" }
    );
    expect(lowRes.message.content).toContain("₹400");
    expect(await prisma.cartItem.count({ where: { cart: { userId: lowUser.userId } } })).toBe(0);
    expect(await prisma.order.count({ where: { userId: lowUser.userId } })).toBe(0);

    // B. Budget ₹5,000 executes qty=10 -> preview -> 1st Yes -> High-value challenge -> 2nd Yes -> 1 Order
    const highTok = await issueEvalToken(prisma, {
      diet: "veg",
      allergens: [],
      city: "Pune",
      budget: 5000
    });
    const highUser = await prisma.apiToken.findUniqueOrThrow({
      where: { tokenHash: hashToken(highTok.token) },
      select: { userId: true }
    });

    const t1 = await runGenieChatTurn(
      { prisma, config: cfg, provider: searchOnlyProvider, clock: () => BASE_TIME },
      highUser.userId,
      { message: "order 10 paneer biryanis for the office" }
    );
    expect(t1.state).toBe("AWAITING_ORDER_CONFIRMATION");
    expect(await prisma.order.count({ where: { userId: highUser.userId } })).toBe(0);

    const t2 = await runGenieChatTurn(
      { prisma, config: cfg, provider: searchOnlyProvider, clock: () => BASE_TIME },
      highUser.userId,
      { conversationId: t1.conversationId, message: "Yes, place it" }
    );
    expect(t2.state).toBe("AWAITING_HIGH_VALUE_CONFIRMATION");
    expect(await prisma.order.count({ where: { userId: highUser.userId } })).toBe(0);

    const t3 = await runGenieChatTurn(
      { prisma, config: cfg, provider: searchOnlyProvider, clock: () => BASE_TIME },
      highUser.userId,
      { conversationId: t1.conversationId, message: "Haan kar do" }
    );
    expect(t3.state).toBe("ORDER_PLACED");
    expect(await prisma.order.count({ where: { userId: highUser.userId } })).toBe(1);
  });
});

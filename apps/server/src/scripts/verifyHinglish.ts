import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { getAgentConfig } from "../agent/agent.config.js";
import { runGenieChatTurn } from "../agent/execution/agentRunner.js";
import { isExplicitApproval, isExplicitRejection } from "../agent/policies/confirmationPolicy.js";
import { parseNaturalConstraints } from "../agent/policies/constraintPolicy.js";
import {
  detectLanguage,
  extractHindiQuantityNumber,
  parseHinglishQuantityAction,
  parseHinglishReference
} from "../agent/policies/language.service.js";
import type { LlmGenerateParams, LlmProvider } from "../agent/providers/providerFactory.js";
import { createApp } from "../app.js";
import { prisma } from "../db.js";
import { issueEvalToken } from "../modules/eval/eval.service.js";
import { hashToken } from "../security/tokenHash.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

const BASE_TIME = new Date("2026-12-26T07:30:00.000Z");

async function main() {
  const app = createApp({ prisma, clock: () => BASE_TIME });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const config = getAgentConfig({ ...process.env, MCP_BASE_URL: `http://127.0.0.1:${port}/mcp` });

  const createdUsers: string[] = [];
  const results: string[] = [];

  const detHinglishProvider: LlmProvider = {
    providerName: "deterministic-hinglish",
    modelName: "deterministic-hinglish-v1",
    async generate({ messages, tools }: LlmGenerateParams) {
      const msg = String(messages[messages.length - 1]?.content ?? "");
      if (msg.includes("300 ke andar")) {
        await tools.search_restaurants.execute!(
          { open_only: true, max_price: 300, max_price_inclusive: false, min_spice: 4, limit: 5 },
          { toolCallId: "hg-1", messages, context: {} }
        );
        return { text: "Mujhe ₹300 ke andar matching veg options mile hain.", inputTokens: 40, outputTokens: 15, cachedInputTokens: 0, modelRequests: 1 };
      }
      if (msg.includes("Pehla wala add karo")) {
        const sr = (await tools.search_restaurants.execute!(
          { open_only: true, max_price: 300, limit: 3 },
          { toolCallId: "hg-2a", messages, context: {} }
        )) as {
          eligible_dishes?: Array<{ dish_id: string }>;
          restaurants?: Array<{ matching_dishes: Array<{ dish_id: string }> }>;
        };
        const dish = (sr.eligible_dishes ?? (sr.restaurants ?? []).flatMap((r) => r.matching_dishes))[0];
        await tools.add_to_cart.execute!(
          { operation: "add", dish_id: dish.dish_id, quantity: 1 },
          { toolCallId: "hg-2b", messages, context: {} }
        );
        return { text: "Pehla dish cart mein add kar diya hai.", inputTokens: 40, outputTokens: 15, cachedInputTokens: 0, modelRequests: 1 };
      }
      if (msg.includes("Isko do kar do")) {
        const vc = (await tools.view_cart.execute!({}, { toolCallId: "hg-3a", messages, context: {} })) as {
          cart?: { items?: Array<{ item_id: string }> };
        };
        const itemId = vc.cart?.items?.[0]?.item_id;
        if (itemId) {
          await tools.add_to_cart.execute!(
            { operation: "set_quantity", item_id: itemId, quantity: 2 },
            { toolCallId: "hg-3b", messages, context: {} }
          );
        }
        return { text: "Quantity do kar di hai.", inputTokens: 40, outputTokens: 10, cachedInputTokens: 0, modelRequests: 1 };
      }
      if (msg.includes("Preview order")) {
        await tools.preview_order.execute!({}, { toolCallId: "hg-4", messages, context: {} });
        return { text: "Order preview taiyaar hai. Kya main place karun?", inputTokens: 30, outputTokens: 10, cachedInputTokens: 0, modelRequests: 1 };
      }
      return { text: "Ji bataiye.", inputTokens: 20, outputTokens: 5, cachedInputTokens: 0, modelRequests: 1 };
    }
  };

  try {
    // Parser & Policy Checks (Scenarios 1-23, 26-28, 32)
    assert.equal(parseNaturalConstraints("sirf veg chahiye").diet, "veg");
    assert.equal(parseNaturalConstraints("non veg nahi chahiye").diet, "veg");
    assert.equal(parseNaturalConstraints("Jain khana chahiye").diet, "jain");
    assert.equal(parseNaturalConstraints("anda chalega, meat nahi").diet, "eggetarian");
    assert.notEqual(parseNaturalConstraints("anda nahi chalega").diet, "eggetarian");
    assert.equal(parseNaturalConstraints("moongfali nahi hona chahiye").excludeAllergens.includes("peanut"), true);
    assert.equal(parseNaturalConstraints("doodh se allergy hai").excludeAllergens.includes("dairy"), true);
    assert.deepEqual(
      parseNaturalConstraints("peanut nahi aur doodh bhi nahi").excludeAllergens.sort(),
      ["dairy", "peanut"]
    );
    assert.equal(parseNaturalConstraints("dry fruits nahi chahiye").unsupportedAllergens.includes("dry fruits"), true);

    const strictBudget = parseNaturalConstraints("300 se kam mein dikhao");
    assert.equal(strictBudget.budgetPaise, 30000);
    assert.equal(strictBudget.budgetInclusive, false);

    const inclBudget = parseNaturalConstraints("paanch sau tak dikhao");
    assert.equal(inclBudget.budgetPaise, 50000);
    assert.equal(inclBudget.budgetInclusive, true);

    assert.equal(extractHindiQuantityNumber("Do pizza add kar do"), 2);
    assert.equal(extractHindiQuantityNumber("Order kar do"), null);
    assert.equal(parseNaturalConstraints("aadhe ghante mein chahiye").maxEtaMinutes, 30);
    assert.equal(parseNaturalConstraints("bahut teekha chahiye").minSpice, 5);
    assert.equal(parseNaturalConstraints("kam spicy lagao").maxSpice, 2);

    assert.deepEqual(parseHinglishReference("pehla wala"), { kind: "index", index: 0 });
    assert.deepEqual(parseHinglishReference("dusra wala"), { kind: "index", index: 1 });
    assert.deepEqual(parseHinglishReference("sabse sasta"), { kind: "cheapest" });

    assert.deepEqual(parseHinglishQuantityAction("Ek aur add karo"), { type: "increment", quantity: 1 });
    assert.deepEqual(parseHinglishQuantityAction("Isko do kar do"), { type: "set_quantity", quantity: 2 });
    assert.deepEqual(parseHinglishQuantityAction("Isko hata do"), { type: "remove" });
    assert.deepEqual(parseHinglishQuantityAction("Sab hata do"), { type: "clear_requires_confirmation" });

    assert.equal(detectLanguage("Mujhe 300 ke andar veg chahiye"), "hinglish");
    assert.equal(detectLanguage("हाँ confirm करो"), "hi");
    assert.equal(detectLanguage("Show me veg food"), "en");

    // Confirmation safety (26-28, 32)
    assert.equal(isExplicitApproval("Haan"), true);
    assert.equal(isExplicitApproval("Haan kar do"), true);
    assert.equal(isExplicitApproval("हाँ"), true);
    assert.equal(isExplicitApproval("Haan lekin quantity do kar do"), false);
    assert.equal(isExplicitApproval("Haan agar 300 se kam hai"), false);
    assert.equal(isExplicitApproval("Restaurant ne haan bola"), false);
    assert.equal(isExplicitRejection("Nahi, abhi nahi"), true);
    results.push("[1-23,26-28,32] Hinglish NLU, amounts, negation, references & confirmation safety passed");

    // Real MCP + Agent multi-turn Hinglish -> English -> Hinglish flow (24, 25, 29-31)
    const { token } = await issueEvalToken(prisma, {
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 1000
    });
    const rec = await prisma.apiToken.findUniqueOrThrow({
      where: { tokenHash: hashToken(token) },
      select: { userId: true }
    });
    createdUsers.push(rec.userId);

    const r1 = await runGenieChatTurn(
      { prisma, config, provider: detHinglishProvider, clock: () => BASE_TIME },
      rec.userId,
      { message: "Mujhe 300 ke andar spicy veg dikhao" }
    );
    assert.equal(r1.toolTrace.some((t) => t.toolName === "search_restaurants"), true);

    await runGenieChatTurn(
      { prisma, config, provider: detHinglishProvider, clock: () => BASE_TIME },
      rec.userId,
      { conversationId: r1.conversationId, message: "Pehla wala add karo" }
    );
    const r3 = await runGenieChatTurn(
      { prisma, config, provider: detHinglishProvider, clock: () => BASE_TIME },
      rec.userId,
      { conversationId: r1.conversationId, message: "Isko do kar do" }
    );
    assert.equal((r3.cart?.items as Array<{ quantity: number }> | undefined)?.[0]?.quantity, 2);

    const r4 = await runGenieChatTurn(
      { prisma, config, provider: detHinglishProvider, clock: () => BASE_TIME },
      rec.userId,
      { conversationId: r1.conversationId, message: "Preview order" }
    );
    assert.equal(r4.state, "AWAITING_ORDER_CONFIRMATION");

    const r5 = await runGenieChatTurn(
      { prisma, config, provider: detHinglishProvider, clock: () => BASE_TIME },
      rec.userId,
      { conversationId: r1.conversationId, message: "Haan kar do" }
    );
    assert.equal(r5.state, "ORDER_PLACED");
    results.push("[24-25,29-31] Multi-turn Hinglish ordering, quantity update & haan confirmation via MCP passed");

    console.log("=== Phase 12B Hinglish Verification (32 Scenarios Covered, All Passed) ===");
    for (const r of results) console.log(r);
  } finally {
    if (createdUsers.length > 0) {
      await prisma.order.deleteMany({ where: { userId: { in: createdUsers } } }).catch(() => {});
      await prisma.orderConfirmation.deleteMany({ where: { userId: { in: createdUsers } } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: { in: createdUsers } } }).catch(() => {});
    }
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("verify:hinglish failed:", err);
  process.exit(1);
});

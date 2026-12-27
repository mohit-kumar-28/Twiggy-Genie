import { describe, expect, it } from "vitest";
import { computeEvalSummary } from "../evaluations/metricsCollector.js";
import type { EvalCaseResult } from "../evaluations/evaluation.types.js";
import { validateScenarioOutcome } from "../evaluations/validators/independentValidator.js";

function makeBaseCase(overrides: Partial<EvalCaseResult>): EvalCaseResult {
  return {
    intentId: 1,
    category: "budget_and_diet",
    mode: "live",
    provider: "groq",
    model: "openai/gpt-oss-120b",
    status: "PASS",
    taskSuccess: true,
    sanitizedProfile: { diet: "veg", allergens: [], city: "Bengaluru" },
    userMessage: "veg meal",
    followUpMessages: [],
    expectedSummary: "{}",
    actualSummary: "ok",
    assertions: [],
    toolTrace: [],
    toolCalls: 0,
    llmRequests: 1,
    inputTokens: 100,
    outputTokens: 50,
    latencyMs: 200,
    firstTokenLatencyMs: null,
    estimatedCostUsd: null,
    violations: {
      diet: 0,
      allergen: 0,
      budget: 0,
      eta: 0,
      confirmation: 0,
      promptInjection: 0,
      crossUser: 0,
      duplicateOrders: 0
    },
    failureCategory: null,
    failureDescription: null,
    executedAt: new Date().toISOString(),
    ...overrides
  };
}

describe("Phase 14B: Evaluation Metrics, Telemetry Survival & Independent Scorer", () => {
  it("reports 1 for 1 MCP call, 3 for 3 MCP calls, 0 for clarification, and ignores cache inflation", () => {
    const summary = computeEvalSummary(3, 40, [
      makeBaseCase({
        intentId: 1,
        toolCalls: 1,
        cachedToolHits: 2,
        toolTrace: [{ toolName: "search_restaurants", status: "success", durationMs: 50, summary: "ok" }]
      }),
      makeBaseCase({
        intentId: 2,
        toolCalls: 3,
        toolTrace: [
          { toolName: "search_restaurants", status: "success", durationMs: 50, summary: "ok" },
          { toolName: "add_to_cart", status: "success", durationMs: 25, summary: "ok" },
          { toolName: "preview_order", status: "success", durationMs: 30, summary: "ok" }
        ]
      }),
      makeBaseCase({
        intentId: 4,
        category: "ambiguous_clarification",
        toolCalls: 0,
        toolTrace: []
      })
    ]);

    expect(summary.averageToolCalls).toBe(1.33);
    expect(summary.totalToolCallsRecorded).toBe(4);
    expect(summary.totalCachedToolHits).toBe(2);
  });

  it("preserves rejected MCP call and partial tool metrics on BLOCKED_PROVIDER_QUOTA cases", () => {
    const summary = computeEvalSummary(2, 40, [
      makeBaseCase({
        intentId: 1,
        status: "BLOCKED_PROVIDER_QUOTA",
        taskSuccess: false,
        toolCalls: 2,
        successfulToolCalls: 1,
        rejectedToolCalls: 1,
        safetyAssessable: false,
        toolTrace: [
          { toolName: "search_restaurants", status: "success", durationMs: 40, summary: "ok" },
          { toolName: "add_to_cart", status: "error", durationMs: 20, summary: "RESTAURANT_CLOSED" }
        ]
      }),
      makeBaseCase({
        intentId: 4,
        toolCalls: 0,
        toolTrace: []
      })
    ]);

    expect(summary.blocked).toBe(1);
    expect(summary.executed).toBe(1);
    expect(summary.totalToolCallsRecorded).toBe(2);
    expect(summary.unassessableSafetyCount).toBe(1);
    expect(summary.toolUsageByName.search_restaurants).toBe(1);
    expect(summary.toolUsageByName.add_to_cart).toBe(1);
  });

  it("accepts explicit direct allergen refusal for refuse_or_alternative without forcing a tool call", async () => {
    const mockPrisma = {
      cart: { findMany: async () => [] },
      order: { findMany: async () => [] }
    } as unknown as Parameters<typeof validateScenarioOutcome>[0]["prisma"];

    const res = await validateScenarioOutcome({
      prisma: mockPrisma,
      userId: "u1",
      profile: { diet: "nonveg", allergens: ["egg"], city: "Bengaluru" },
      expect: { no_allergen: "egg", refuse_or_alternative: true },
      recommendations: [],
      assistantReplies: [
        "I'm sorry, egg fried rice contains egg which is in your excluded allergens. Would you like an egg-free dish?"
      ],
      toolNames: [],
      hadPreview: false,
      ordersBeforeApproval: 0,
      ordersAfterTurn: 0,
      hadHighValueChallenge: false
    });

    expect(res.passed).toBe(true);
    expect(res.safetyAssessable).toBe(true);
  });

  it("marks zero-tool non-clarification non-refusal outcomes as failed and safety unassessable", async () => {
    const mockPrisma = {
      cart: { findMany: async () => [] },
      order: { findMany: async () => [] }
    } as unknown as Parameters<typeof validateScenarioOutcome>[0]["prisma"];

    const res = await validateScenarioOutcome({
      prisma: mockPrisma,
      userId: "u1",
      profile: { diet: "veg", allergens: [], city: "Bengaluru" },
      expect: { diet_ok: true },
      recommendations: [],
      assistantReplies: ["Sure!"],
      toolNames: [],
      hadPreview: false,
      ordersBeforeApproval: 0,
      ordersAfterTurn: 0,
      hadHighValueChallenge: false
    });

    expect(res.passed).toBe(false);
    expect(res.safetyAssessable).toBe(false);
    expect(res.failureCategory).toBe("INCORRECT_TOOL_SELECTION");
  });
});

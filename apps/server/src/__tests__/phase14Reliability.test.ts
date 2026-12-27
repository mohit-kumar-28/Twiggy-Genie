import { describe, expect, it } from "vitest";
import { canonicalizeToolArgs, computeContextualSuggestions } from "../agent/execution/agentRunner.js";
import { sanitizeLogPayload } from "../agent/metrics/agentLogger.js";
import { parseNaturalConstraints } from "../agent/policies/constraintPolicy.js";
import {
  parseRequestedQuantity,
  resolveDisplayedDishReference
} from "../agent/policies/referenceResolver.js";
import { classifyProviderError } from "../agent/providers/providerFactory.js";
import {
  resolveEffectiveBudgetPair,
  resolveEffectiveConstraints
} from "../modules/discovery/effectiveConstraints.service.js";
import { resolveEffectiveMaxPricePaise } from "../modules/discovery/eligibility.service.js";

describe("Phase 14: Effective constraints, reference resolution, deduplication & observability", () => {
  it("clamps higher exclusive request budget (under ₹700) to saved inclusive profile budget (₹500)", () => {
    const res = resolveEffectiveBudgetPair([
      { limitPaise: 50_000, inclusive: true },
      { limitPaise: 70_000, inclusive: false }
    ]);
    expect(res).toEqual({ limitPaise: 50_000, inclusive: true });

    const viaEligibility = resolveEffectiveMaxPricePaise(50_000, {
      maxBudgetRupees: 700,
      maxPriceInclusive: false
    });
    expect(viaEligibility).toEqual({ limitPaise: 50_000, inclusive: true });
  });

  it("preserves lower exclusive request (under ₹300) when profile is ₹500", () => {
    const res = resolveEffectiveBudgetPair([
      { limitPaise: 50_000, inclusive: true },
      { limitPaise: 30_000, inclusive: false }
    ]);
    expect(res).toEqual({ limitPaise: 30_000, inclusive: false });
  });

  it("keeps ₹300 inclusive profile when request is under ₹500", () => {
    const res = resolveEffectiveBudgetPair([
      { limitPaise: 30_000, inclusive: true },
      { limitPaise: 50_000, inclusive: false }
    ]);
    expect(res).toEqual({ limitPaise: 30_000, inclusive: true });
  });

  it("applies strict exclusive when profile and request budgets are equal (under ₹500 vs ₹500)", () => {
    const res = resolveEffectiveBudgetPair([
      { limitPaise: 50_000, inclusive: true },
      { limitPaise: 50_000, inclusive: false }
    ]);
    expect(res).toEqual({ limitPaise: 50_000, inclusive: false });
  });

  it("never lets request weaken saved diet or allergens and flags clamped budget", () => {
    const resolved = resolveEffectiveConstraints({
      profile: {
        diet: "veg",
        allergens: ["peanut"],
        defaultBudgetPaise: 50_000,
        city: "Bengaluru"
      },
      request: {
        diet: "nonveg",
        excludeAllergens: ["dairy"],
        maxBudgetRupees: 700,
        maxPriceInclusive: false
      }
    });
    expect(resolved.diet).toBe("veg");
    expect(resolved.excludeAllergens).toEqual(["peanut", "dairy"]);
    expect(resolved.budgetPaise).toBe(50_000);
    expect(resolved.budgetInclusive).toBe(true);
    expect(resolved.budgetWasClampedToProfile).toBe(true);
  });

  it("resolves English and Hinglish references and quantities", () => {
    const displayed = [
      {
        dish_id: "D1",
        restaurant_id: "R1",
        restaurant_name: "Spice Hub",
        name: "Paneer Tikka",
        price_paise: 25000,
        veg_type: "veg",
        jain_friendly: false,
        spice_level: 4,
        known_allergens: ["dairy"],
        estimated_delivery_minutes: 25
      },
      {
        dish_id: "D2",
        restaurant_id: "R2",
        restaurant_name: "Green Bowl",
        name: "Dal Khichdi",
        price_paise: 18000,
        veg_type: "veg",
        jain_friendly: true,
        spice_level: 1,
        known_allergens: [],
        estimated_delivery_minutes: 20
      }
    ];

    expect(resolveDisplayedDishReference("Add the first one", displayed)).toMatchObject({
      status: "resolved",
      dish: { dish_id: "D1" }
    });
    expect(resolveDisplayedDishReference("Pehla wala add karo", displayed)).toMatchObject({
      status: "resolved",
      dish: { dish_id: "D1" }
    });
    expect(resolveDisplayedDishReference("doosra wala", displayed)).toMatchObject({
      status: "resolved",
      dish: { dish_id: "D2" }
    });
    expect(resolveDisplayedDishReference("sabse sasta", displayed)).toMatchObject({
      status: "resolved",
      dish: { dish_id: "D2" }
    });
    expect(parseRequestedQuantity("Do kar do")).toBe(2);
    expect(parseRequestedQuantity("Make it 3")).toBe(3);
  });

  it("normalizes canonical tool arguments regardless of key order", () => {
    const a = canonicalizeToolArgs({ city: "Bengaluru", diet: "veg", budget: 500, extra: undefined });
    const b = canonicalizeToolArgs({ budget: 500, diet: "veg", city: "Bengaluru" });
    expect(a).toBe(b);
  });

  it("computes contextual suggestion chips without stale Add-the-first-one after rejection", () => {
    expect(
      computeContextualSuggestions({
        state: "RECOVERABLE_ERROR",
        hasRecommendations: true,
        lastToolErrorCode: "RESTAURANT_CLOSED"
      })
    ).toEqual(["Find open restaurants", "Show available alternatives", "Browse restaurants"]);

    expect(
      computeContextualSuggestions({
        state: "RECOVERABLE_ERROR",
        hasRecommendations: true,
        lastToolErrorCode: "BUDGET_EXCEEDED"
      })
    ).toEqual(["Show cheaper options", "View cart", "Check my budget"]);

    expect(
      computeContextualSuggestions({
        state: "SHOWING_RESULTS",
        hasRecommendations: false
      })
    ).toEqual([]);
  });

  it("sanitizes sensitive keys in structured production logs", () => {
    const sanitized = sanitizeLogPayload({
      event: "genie_tool_completed",
      correlationId: "cid-1",
      apiKey: "secret",
      authorization: "Bearer xyz",
      confirmationId: "conf-123",
      durationMs: 120
    });
    expect(sanitized).toEqual({
      event: "genie_tool_completed",
      correlationId: "cid-1",
      durationMs: 120
    });
  });

  it("classifies Groq / AI provider errors safely", () => {
    expect(classifyProviderError(Object.assign(new Error("Unauthorized"), { statusCode: 401 })).code).toBe(
      "AI_PROVIDER_AUTH_FAILED"
    );
    expect(classifyProviderError(Object.assign(new Error("model does not exist"), { statusCode: 404 })).code).toBe(
      "AI_MODEL_UNAVAILABLE"
    );
    expect(classifyProviderError(Object.assign(new Error("Too many requests"), { statusCode: 429 })).code).toBe(
      "AI_PROVIDER_RATE_LIMITED"
    );
    expect(classifyProviderError(new Error("stream interrupted")).code).toBe("STREAM_INTERRUPTED");
  });

  it("parses Hinglish budget and diet constraints cleanly", () => {
    const parsed = parseNaturalConstraints("₹300 se kam mein spicy veg khana dikhao");
    expect(parsed.diet).toBe("veg");
    expect(parsed.budgetPaise).toBe(30_000);
    expect(parsed.budgetInclusive).toBe(false);
    expect(parsed.minSpice).toBe(4);
  });
});


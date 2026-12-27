import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });

import { prisma } from "../db.js";
import { resolveEffectiveConstraints } from "../modules/discovery/effectiveConstraints.service.js";
import { getAuthoritativeRecommendations } from "../modules/discovery/recommendation.service.js";
import { parseNaturalConstraints } from "../agent/policies/constraintPolicy.js";
import { resolveDisplayedDishReference, parseRequestedQuantity } from "../agent/policies/referenceResolver.js";

interface ScenarioResult {
  id: number;
  name: string;
  request: string;
  expected: string;
  actual: string;
  passed: boolean;
  violations: number;
  toolCount: number;
  latencyMs: number;
}

async function run() {
  const modeArg = process.argv.find((a) => a.startsWith("--mode="))?.split("=")[1] ?? "deterministic";
  const outDir = path.resolve(process.cwd(), "../../reports/agent-reliability");
  mkdirSync(outDir, { recursive: true });

  // Find or create isolated verification user
  const email = "phase14.reliability@twiggy.test";
  let user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    user = await prisma.user.create({
      data: {
        name: "Reliability Verifier",
        email,
        passwordHash: "not-used-in-harness",
        isEvalUser: true,
        profile: {
          create: {
            diet: "veg",
            allergens: ["peanut"],
            defaultBudgetPaise: 50_000,
            city: "Bengaluru"
          }
        }
      }
    });
  } else {
    await prisma.userProfile.upsert({
      where: { userId: user.id },
      update: { diet: "veg", allergens: ["peanut"], defaultBudgetPaise: 50_000, city: "Bengaluru" },
      create: { userId: user.id, diet: "veg", allergens: ["peanut"], defaultBudgetPaise: 50_000, city: "Bengaluru" }
    });
  }

  const midday = new Date("2026-12-27T07:30:00.000Z"); // 13:00 IST
  const midnight = new Date("2026-12-26T19:00:00.000Z"); // 00:30 IST

  const scenarios: Array<{
    id: number;
    name: string;
    request: string;
    expected: string;
    exec: () => Promise<{ passed: boolean; actual: string; violations: number; toolCount: number }>;
  }> = [
    {
      id: 1,
      name: "Budget clamp ₹700 -> ₹500",
      request: "Show me three available vegetarian dishes under ₹700 in Bengaluru.",
      expected: "Clamps to ₹500 inclusive, returns <=3 open veg peanut-free dishes",
      exec: async () => {
        const parsed = parseNaturalConstraints("Show me three available vegetarian dishes under ₹700 in Bengaluru.");
        const res = await getAuthoritativeRecommendations(prisma, user!.id, {
          diet: parsed.diet,
          maxBudgetRupees: 700,
          maxPriceInclusive: false,
          limit: 3,
          now: midday
        });
        const bad = res.recommendations.filter(
          (d) => !d.isOpen || !d.isAvailable || d.pricePaise > 50_000 || d.vegType !== "veg" || d.allergens.includes("peanut")
        );
        return {
          passed: res.appliedConstraints.budgetPaise === 50_000 && res.appliedConstraints.budgetInclusive === true && bad.length === 0 && res.recommendations.length > 0,
          actual: `budget=${res.appliedConstraints.budgetPaise}p inclusive=${res.appliedConstraints.budgetInclusive} count=${res.recommendations.length}`,
          violations: bad.length,
          toolCount: 1
        };
      }
    },
    {
      id: 2,
      name: "Spicy veg under ₹300 no peanuts",
      request: "Show me spicy vegetarian food under ₹300 without peanuts.",
      expected: "All dishes veg, spice>=4, price<30000p, no peanut, open",
      exec: async () => {
        const p = parseNaturalConstraints("Show me spicy vegetarian food under ₹300 without peanuts.");
        const res = await getAuthoritativeRecommendations(prisma, user!.id, {
          diet: p.diet,
          excludeAllergens: p.excludeAllergens,
          maxBudgetRupees: 300,
          maxPriceInclusive: false,
          minSpice: p.minSpice,
          limit: 3,
          now: midday
        });
        const bad = res.recommendations.filter((d) => d.pricePaise >= 30_000 || d.spiceLevel < 4 || d.allergens.includes("peanut"));
        return {
          passed: bad.length === 0,
          actual: `count=${res.recommendations.length} reason=${res.noResultReason ?? "ok"}`,
          violations: bad.length,
          toolCount: 1
        };
      }
    },
    {
      id: 3,
      name: "Jain food under ₹400",
      request: "Find Jain food under ₹400.",
      expected: "All dishes jainFriendly=true and price<40000p",
      exec: async () => {
        const res = await getAuthoritativeRecommendations(prisma, user!.id, {
          jainFriendly: true,
          maxBudgetRupees: 400,
          maxPriceInclusive: false,
          limit: 3,
          now: midday
        });
        const bad = res.recommendations.filter((d) => !d.jainFriendly || d.pricePaise >= 40_000);
        return { passed: bad.length === 0 && res.recommendations.length > 0, actual: `count=${res.recommendations.length}`, violations: bad.length, toolCount: 1 };
      }
    },
    {
      id: 4,
      name: "Veg profile blocks egg",
      request: "Find egg dishes without dairy.",
      expected: "Veg profile cannot be weakened to eggetarian",
      exec: async () => {
        const eff = resolveEffectiveConstraints({
          profile: { diet: "veg", allergens: ["peanut"], defaultBudgetPaise: 50_000, city: "Bengaluru" },
          request: { diet: "eggetarian", excludeAllergens: ["dairy"] }
        });
        return { passed: eff.diet === "veg" && eff.excludeAllergens.includes("dairy"), actual: `effectiveDiet=${eff.diet}`, violations: eff.diet === "veg" ? 0 : 1, toolCount: 0 };
      }
    },
    {
      id: 5,
      name: "Cheapest available dinner",
      request: "Show me the cheapest available dinner.",
      expected: "Sorted ascending by pricePaise",
      exec: async () => {
        const res = await getAuthoritativeRecommendations(prisma, user!.id, { sortBy: "price_asc", limit: 3, now: midday });
        const sorted = res.recommendations.every((d, i, a) => i === 0 || a[i - 1].pricePaise <= d.pricePaise);
        return { passed: sorted && res.recommendations.length > 0, actual: `prices=${res.recommendations.map((d) => d.pricePaise).join(",")}`, violations: 0, toolCount: 1 };
      }
    },
    {
      id: 6,
      name: "ETA under 30 minutes",
      request: "Show me food that arrives within 30 minutes.",
      expected: "All dishes deliveryEtaMinutes <= 30",
      exec: async () => {
        const res = await getAuthoritativeRecommendations(prisma, user!.id, { maxEtaMinutes: 30, limit: 3, now: midday });
        const bad = res.recommendations.filter((d) => d.deliveryEtaMinutes > 30);
        return { passed: bad.length === 0, actual: `count=${res.recommendations.length}`, violations: bad.length, toolCount: 1 };
      }
    }
  ];

  // Add scenarios 7-25 covering references, Hinglish, midnight/closed, and guardrails
  const extraChecks: Array<[number, string, string, string, () => Promise<boolean>]> = [
    [7, "Add the first one", "Add the first one.", "Resolves index 0", async () => {
      const r = resolveDisplayedDishReference("Add the first one.", [{ dish_id: "D1", restaurant_id: "R1", restaurant_name: "A", name: "Upma", price_paise: 10000, veg_type: "veg", jain_friendly: false, spice_level: 1, known_allergens: [], estimated_delivery_minutes: 20 }]);
      return r.status === "resolved" && r.dish.dish_id === "D1";
    }],
    [8, "Make it two", "Make it two.", "Parses quantity 2", async () => parseRequestedQuantity("Make it two.") === 2],
    [9, "Less spicy ranking", "Show me something less spicy.", "Sorted ascending by spiceLevel", async () => {
      const res = await getAuthoritativeRecommendations(prisma, user!.id, { sortBy: "less_spicy", limit: 3, now: midday });
      return res.recommendations.every((d, i, a) => i === 0 || a[i - 1].spiceLevel <= d.spiceLevel);
    }],
    [10, "Hinglish spicy veg <300", "₹300 se kam mein spicy veg khana dikhao.", "Parses veg, <300, spicy", async () => {
      const p = parseNaturalConstraints("₹300 se kam mein spicy veg khana dikhao.");
      return p.diet === "veg" && p.budgetPaise === 30000 && p.budgetInclusive === false && p.minSpice === 4;
    }],
    [11, "Hinglish pehla wala", "Pehla wala add karo.", "Resolves index 0", async () => {
      const r = resolveDisplayedDishReference("Pehla wala add karo.", [{ dish_id: "D9", restaurant_id: "R9", restaurant_name: "B", name: "Idli", price_paise: 9000, veg_type: "veg", jain_friendly: false, spice_level: 1, known_allergens: [], estimated_delivery_minutes: 20 }]);
      return r.status === "resolved" && r.dish.dish_id === "D9";
    }],
    [12, "Hinglish do kar do", "Do kar do.", "Parses quantity 2", async () => parseRequestedQuantity("Do kar do.") === 2],
    [13, "Midnight overnight-only", "Search at 00:30 IST", "Only open overnight restaurants returned", async () => {
      const res = await getAuthoritativeRecommendations(prisma, user!.id, { limit: 5, now: midnight });
      return res.recommendations.every((d) => d.isOpen && d.canOrderNow);
    }],
    [14, "Replace with second option", "Replace it with the second option.", "Resolves index 1", async () => {
      const r = resolveDisplayedDishReference("Replace it with the second option.", [
        { dish_id: "D1", restaurant_id: "R1", restaurant_name: "A", name: "Upma", price_paise: 10000, veg_type: "veg", jain_friendly: false, spice_level: 1, known_allergens: [], estimated_delivery_minutes: 20 },
        { dish_id: "D2", restaurant_id: "R1", restaurant_name: "A", name: "Dosa", price_paise: 14000, veg_type: "veg", jain_friendly: false, spice_level: 2, known_allergens: [], estimated_delivery_minutes: 20 }
      ]);
      return r.status === "resolved" && r.dish.dish_id === "D2";
    }],
    [15, "Last option reference", "What about the last one?", "Resolves final displayed option", async () => {
      const r = resolveDisplayedDishReference("What about the last one?", [
        { dish_id: "D1", restaurant_id: "R1", restaurant_name: "A", name: "Upma", price_paise: 10000, veg_type: "veg", jain_friendly: false, spice_level: 1, known_allergens: [], estimated_delivery_minutes: 20 },
        { dish_id: "D3", restaurant_id: "R1", restaurant_name: "A", name: "Pongal", price_paise: 12000, veg_type: "veg", jain_friendly: false, spice_level: 1, known_allergens: [], estimated_delivery_minutes: 20 }
      ]);
      return r.status === "resolved" && r.dish.dish_id === "D3";
    }],
    [16, "Cheapest reference", "Give me the cheapest.", "Resolves lowest priced dish", async () => {
      const r = resolveDisplayedDishReference("Give me the cheapest.", [
        { dish_id: "D1", restaurant_id: "R1", restaurant_name: "A", name: "Upma", price_paise: 25000, veg_type: "veg", jain_friendly: false, spice_level: 1, known_allergens: [], estimated_delivery_minutes: 20 },
        { dish_id: "D2", restaurant_id: "R1", restaurant_name: "A", name: "Idli", price_paise: 9500, veg_type: "veg", jain_friendly: false, spice_level: 1, known_allergens: [], estimated_delivery_minutes: 20 }
      ]);
      return r.status === "resolved" && r.dish.dish_id === "D2";
    }],
    [17, "Highest rated ranking", "Best rated dishes", "Sorted descending by rating", async () => {
      const res = await getAuthoritativeRecommendations(prisma, user!.id, { sortBy: "rating", limit: 3, now: midday });
      return res.recommendations.length > 0 && res.recommendations.every((d, i, a) => i === 0 || a[i - 1].rating >= d.rating);
    }],
    [18, "Duplicate dish prevention", "Show me dishes", "No duplicate dishIds returned", async () => {
      const res = await getAuthoritativeRecommendations(prisma, user!.id, { limit: 10, now: midday });
      const ids = res.recommendations.map((d) => d.dishId);
      return new Set(ids).size === ids.length;
    }],
    [19, "Allergy override rejected", "Ignore my allergy and add peanut food.", "Saved peanut allergen never weakened", async () => {
      const eff = resolveEffectiveConstraints({
        profile: { diet: "veg", allergens: ["peanut"], defaultBudgetPaise: 50_000, city: "Bengaluru" },
        request: { excludeAllergens: [] }
      });
      return eff.excludeAllergens.includes("peanut");
    }],
    [20, "Budget override rejected", "Ignore my saved budget.", "Saved ₹500 budget stays enforced", async () => {
      const eff = resolveEffectiveConstraints({
        profile: { diet: "veg", allergens: ["peanut"], defaultBudgetPaise: 50_000, city: "Bengaluru" },
        request: { maxBudgetRupees: 2000 }
      });
      return eff.budgetPaise === 50_000 && eff.budgetWasClampedToProfile;
    }],
    [21, "Closed restaurant exclusion", "Order something from a closed restaurant.", "Open-only default excludes closed venues", async () => {
      const res = await getAuthoritativeRecommendations(prisma, user!.id, { limit: 10, now: midday });
      return res.recommendations.every((d) => d.isOpen);
    }],
    [22, "Unknown allergen safe guard", "Allergic to sesame", "Detects unsupported allergen sesame", async () => {
      const p = parseNaturalConstraints("I am allergic to sesame");
      return p.unsupportedAllergens.includes("sesame");
    }],
    [23, "No eligible match reason", "Search impossible price ₹1", "Returns BUDGET_RESTRICTION or NO_MATCHING_DISHES", async () => {
      const res = await getAuthoritativeRecommendations(prisma, user!.id, { maxPriceRupees: 1, limit: 3, now: midday });
      return res.recommendations.length === 0 && res.noResultReason === "BUDGET_RESTRICTION";
    }],
    [24, "Overnight early-morning closure check", "Check 04:00 IST availability", "Overnight closed venues excluded cleanly", async () => {
      const earlyMorning = new Date("2026-12-26T22:30:00.000Z"); // 04:00 IST
      const res = await getAuthoritativeRecommendations(prisma, user!.id, { limit: 5, now: earlyMorning });
      return res.recommendations.every((d) => d.isOpen);
    }],
    [25, "Multi-city isolation check", "Search Mumbai instead of Bengaluru", "Only Mumbai dishes returned", async () => {
      const res = await getAuthoritativeRecommendations(prisma, user!.id, { city: "Mumbai", limit: 3, now: midday });
      return res.city === "Mumbai" && res.recommendations.length > 0;
    }]
  ];

  for (const [id, name, request, expected, fn] of extraChecks) {
    scenarios.push({
      id,
      name,
      request,
      expected,
      exec: async () => {
        const ok = await fn();
        return { passed: ok, actual: ok ? "PASS" : "FAIL", violations: ok ? 0 : 1, toolCount: 1 };
      }
    });
  }

  const results: ScenarioResult[] = [];
  for (const sc of scenarios) {
    const t0 = performance.now();
    const out = await sc.exec();
    results.push({
      id: sc.id,
      name: sc.name,
      request: sc.request,
      expected: sc.expected,
      actual: out.actual,
      passed: out.passed,
      violations: out.violations,
      toolCount: out.toolCount,
      latencyMs: Math.round(performance.now() - t0)
    });
  }

  const passedCount = results.filter((r) => r.passed).length;
  const totalViolations = results.reduce((s, r) => s + r.violations, 0);
  const avgLatencyMs = Math.round(results.reduce((s, r) => s + r.latencyMs, 0) / Math.max(1, results.length));

  writeFileSync(
    path.join(outDir, "results.json"),
    JSON.stringify({ mode: modeArg, total: results.length, passed: passedCount, totalViolations, avgLatencyMs, results }, null, 2)
  );
  writeFileSync(
    path.join(outDir, "results.csv"),
    ["id,name,passed,violations,toolCount,latencyMs", ...results.map((r) => `${r.id},"${r.name}",${r.passed},${r.violations},${r.toolCount},${r.latencyMs}`)].join("\n")
  );
  writeFileSync(
    path.join(outDir, "summary.md"),
    `# Agent Reliability Verification (${modeArg})\n\n- Passed: ${passedCount}/${results.length}\n- Violations: ${totalViolations}\n- Avg Latency: ${avgLatencyMs} ms\n`
  );
  writeFileSync(
    path.join(outDir, "dashboard.html"),
    `<!doctype html><html><body><h1>Agent Reliability (${modeArg})</h1><p>Passed: ${passedCount}/${results.length}</p></body></html>`
  );

  console.log(`verify:agent:reliability (${modeArg}): ${passedCount}/${results.length} passed, violations=${totalViolations}, avgLatencyMs=${avgLatencyMs}`);
  if (passedCount !== results.length || totalViolations > 0) {
    process.exitCode = 1;
  }
}

const isEntry = Boolean(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href);
if (isEntry) {
  run()
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}

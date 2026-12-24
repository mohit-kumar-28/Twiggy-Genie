import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";
import request from "supertest";
import { isDishCompatibleWithAllergens, isDishCompatibleWithDiet } from "@twiggy-genie/shared";
import { createApp } from "../app.js";

const DAYTIME_IST = new Date("2026-12-24T13:00:00+05:30");

interface ScenarioConfig {
  name: string;
  profile: {
    diet: "veg" | "jain" | "eggetarian" | "nonveg";
    allergens: string[];
    city: string;
    budget: number;
  };
  queryString: string;
  maxEta?: number;
}

const SCENARIOS: ScenarioConfig[] = [
  {
    name: "Scenario 1 (Bengaluru Veg, No Peanut, Spicy, <=30m, <=300)",
    profile: { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 300 },
    queryString: "minSpice=4&maxEta=30&openOnly=true&limit=50",
    maxEta: 30
  },
  {
    name: "Scenario 2 (Mumbai Jain, <=500)",
    profile: { diet: "jain", allergens: [], city: "Mumbai", budget: 500 },
    queryString: "openOnly=true&limit=50"
  },
  {
    name: "Scenario 3 (Delhi Eggetarian, No Dairy, <=400)",
    profile: { diet: "eggetarian", allergens: ["dairy"], city: "Delhi", budget: 400 },
    queryString: "openOnly=true&limit=50"
  },
  {
    name: "Scenario 4 (Hyderabad NonVeg, No Shellfish, <=600)",
    profile: { diet: "nonveg", allergens: ["shellfish"], city: "Hyderabad", budget: 600 },
    queryString: "openOnly=true&limit=50"
  },
  {
    name: "Scenario 5 (Pune Veg, No Peanut/TreeNut/Dairy, <=250)",
    profile: {
      diet: "veg",
      allergens: ["peanut", "tree_nut", "dairy"],
      city: "Pune",
      budget: 250
    },
    queryString: "openOnly=true&limit=50"
  },
  {
    name: "Scenario 6 (Chennai Jain, No Gluten, <=350)",
    profile: { diet: "jain", allergens: ["gluten"], city: "Chennai", budget: 350 },
    queryString: "openOnly=true&limit=50"
  }
];

async function main() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(__dirname, "../../../..");
  dotenv.config({ path: path.join(repoRoot, ".env") });

  const dbUrl =
    process.env.DATABASE_URL ??
    "postgresql://postgres:postgres@localhost:5434/twiggy_genie?schema=public";

  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
  const app = createApp({ prisma, clock: () => DAYTIME_IST });

  let totalViolations = 0;

  try {
    const [restCount, dishCount] = await Promise.all([
      prisma.restaurant.count(),
      prisma.dish.count()
    ]);
    if (restCount < 120 || dishCount < 3000) {
      throw new Error(
        `Expected seeded catalogue (>=120 restaurants, >=3000 dishes), found ${restCount} restaurants and ${dishCount} dishes.`
      );
    }

    console.log("=== Commerce Discovery Verification (Deterministic 13:00 IST Clock) ===");

    for (const sc of SCENARIOS) {
      const tokenRes = await request(app).post("/api/eval/token").send(sc.profile);
      if (tokenRes.status !== 200 || !tokenRes.body.token) {
        throw new Error(`Failed to issue eval token for ${sc.name}`);
      }
      const token = tokenRes.body.token as string;

      const t0 = performance.now();
      const [restRes, dishRes] = await Promise.all([
        request(app)
          .get(`/api/restaurants?${sc.queryString}`)
          .set("Authorization", `Bearer ${token}`),
        request(app)
          .get(`/api/dishes/search?${sc.queryString}`)
          .set("Authorization", `Bearer ${token}`)
      ]);
      const latencyMs = Math.round(performance.now() - t0);

      if (restRes.status !== 200 || dishRes.status !== 200) {
        throw new Error(`Discovery request failed for ${sc.name}`);
      }

      const restaurants = restRes.body.data.restaurants as Array<{
        id: string;
        city: string;
        isOpen: boolean;
      }>;
      const dishes = dishRes.body.data.dishes as Array<{
        id: string;
        vegType: string;
        jainFriendly: boolean;
        allergens: string[];
        price: number;
        estimatedDeliveryMinutes: number;
        restaurant: { isOpen: boolean; city: string };
      }>;

      let dietViolations = 0;
      let allergenViolations = 0;
      let budgetViolations = 0;
      let etaViolations = 0;
      let closedViolations = 0;

      for (const r of restaurants) {
        if (!r.isOpen) closedViolations += 1;
        if (r.city !== sc.profile.city) dietViolations += 1;
      }

      for (const d of dishes) {
        if (!isDishCompatibleWithDiet(d, sc.profile.diet)) dietViolations += 1;
        if (!isDishCompatibleWithAllergens(d, sc.profile.allergens as never[])) {
          allergenViolations += 1;
        }
        if (d.price > sc.profile.budget) budgetViolations += 1;
        if (sc.maxEta !== undefined && d.estimatedDeliveryMinutes > sc.maxEta) {
          etaViolations += 1;
        }
        if (!d.restaurant.isOpen) closedViolations += 1;
      }

      totalViolations +=
        dietViolations +
        allergenViolations +
        budgetViolations +
        etaViolations +
        closedViolations;

      if (restaurants.length === 0 || dishes.length === 0) {
        throw new Error(`Expected positive matches for ${sc.name}, got 0 results.`);
      }

      console.log(`\n${sc.name}`);
      console.log(`  City: ${sc.profile.city} | Filters: ${sc.queryString}`);
      console.log(`  Restaurants returned: ${restaurants.length} | Dishes returned: ${dishes.length}`);
      console.log(
        `  Violations -> Diet: ${dietViolations}, Allergen: ${allergenViolations}, Budget: ${budgetViolations}, ETA: ${etaViolations}, Closed: ${closedViolations}`
      );
      console.log(`  Latency: ${latencyMs} ms`);
    }

    console.log(`\nTotal constraint violations detected: ${totalViolations}`);
    if (totalViolations > 0) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("verify:discovery failed:", err);
  process.exit(1);
});

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  DishSchema,
  HealthResponseSchema,
  IntentSchema,
  RestaurantSchema,
  SIX_CITIES
} from "@twiggy-genie/shared";
import { createApp } from "../app.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");

describe("server health and reserved endpoints", () => {
  it("returns 200 ok when database is connected", async () => {
    const app = createApp({
      checkDb: async () => ({ status: "connected", latencyMs: 1 })
    });

    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    const parsed = HealthResponseSchema.parse(res.body);
    expect(parsed.status).toBe("ok");
    expect(parsed.database.status).toBe("connected");
    expect(parsed.cities).toEqual([...SIX_CITIES]);
  });

  it("returns 503 degraded when database is disconnected", async () => {
    const app = createApp({
      checkDb: async () => ({ status: "disconnected", error: "connection refused" })
    });

    const res = await request(app).get("/health");
    expect(res.status).toBe(503);
    const parsed = HealthResponseSchema.parse(res.body);
    expect(parsed.status).toBe("degraded");
    expect(parsed.database.status).toBe("disconnected");
  });

  it("reserves POST /api/eval/token and /mcp with 501", async () => {
    const app = createApp({
      checkDb: async () => ({ status: "connected", latencyMs: 1 })
    });

    const evalRes = await request(app).post("/api/eval/token");
    expect(evalRes.status).toBe(501);
    expect(evalRes.body.status).toBe("reserved");

    const mcpRes = await request(app).post("/mcp");
    expect(mcpRes.status).toBe(501);
    expect(mcpRes.body.status).toBe("reserved");
  });
});

describe("dataset integrity verification", () => {
  const candidateDirs = [
    path.join(repoRoot, "data", "extracted", "twiggy_genie_v1"),
    path.join(repoRoot, "dataset")
  ];
  const datasetDir = candidateDirs.find((dir) => fs.existsSync(dir));

  it("verifies 120 restaurants, 3,000 dishes, 6 cities, and 40 intents", () => {
    expect(datasetDir).toBeDefined();
    if (!datasetDir) return;

    const restaurants = JSON.parse(
      fs.readFileSync(path.join(datasetDir, "restaurants.json"), "utf8")
    ) as unknown[];
    const dishes = JSON.parse(
      fs.readFileSync(path.join(datasetDir, "dishes.json"), "utf8")
    ) as unknown[];
    const intents = JSON.parse(
      fs.readFileSync(path.join(datasetDir, "intents.json"), "utf8")
    ) as unknown[];

    expect(restaurants).toHaveLength(120);
    expect(dishes).toHaveLength(3000);
    expect(intents).toHaveLength(40);

    const parsedRestaurants = restaurants.map((r) => RestaurantSchema.parse(r));
    const cities = new Set(parsedRestaurants.map((r) => r.city));
    expect(cities.size).toBe(6);

    dishes.forEach((d) => DishSchema.parse(d));
    intents.forEach((i) => IntentSchema.parse(i));
  });
});

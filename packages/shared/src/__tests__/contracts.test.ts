import { describe, expect, it } from "vitest";
import {
  DishSchema,
  HealthResponseSchema,
  IntentSchema,
  RestaurantSchema,
  SIX_CITIES
} from "../index.js";

describe("shared contracts", () => {
  it("defines all six supported cities", () => {
    expect(SIX_CITIES).toEqual([
      "Bengaluru",
      "Mumbai",
      "Delhi",
      "Hyderabad",
      "Chennai",
      "Pune"
    ]);
  });

  it("validates a restaurant payload", () => {
    const parsed = RestaurantSchema.parse({
      id: "R001",
      name: "Chaat Hub 1",
      city: "Bengaluru",
      cuisine: "South Indian",
      description: "South Indian favourites in Bengaluru, cooked fresh.",
      lat: 13.04221,
      lng: 77.61355,
      rating: 4.7,
      open_hours: "10:00-23:00",
      is_open: true,
      price_band: 2
    });
    expect(parsed.id).toBe("R001");
  });

  it("validates a dish payload with spice_level 0", () => {
    const parsed = DishSchema.parse({
      id: "D0003",
      restaurant_id: "R001",
      name: "Rava Upma",
      veg_type: "veg",
      jain_friendly: true,
      spice_level: 0,
      allergens: ["gluten", "tree_nut"],
      price: 343,
      prep_minutes: 10,
      rating: 4.6
    });
    expect(parsed.allergens).toHaveLength(2);
  });

  it("validates an intent payload", () => {
    const parsed = IntentSchema.parse({
      id: 1,
      profile: { diet: "veg", allergens: ["peanut"], city: "Bengaluru" },
      text: "order something spicy under 300",
      expect: { diet_ok: true, no_allergen: "peanut", max_total: 300 }
    });
    expect(parsed.id).toBe(1);
  });

  it("validates health response contract", () => {
    const parsed = HealthResponseSchema.parse({
      status: "ok",
      service: "twiggy-genie-server",
      version: "0.1.0",
      timestamp: new Date().toISOString(),
      cities: [...SIX_CITIES],
      database: { status: "connected", latencyMs: 2 },
      reservedEndpoints: ["POST /api/eval/token", "/mcp"]
    });
    expect(parsed.status).toBe("ok");
  });
});

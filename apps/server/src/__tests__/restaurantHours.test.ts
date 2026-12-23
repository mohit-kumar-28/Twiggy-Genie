import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { evaluateRestaurantAvailability } from "../modules/availability/restaurantHours.service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");

describe("restaurant opening hours and IST availability", () => {
  const normal = { openHours: "10:00-22:00", closingHours: "22:00", isOvernight: false, isOpen: true };
  const overnight = { openHours: "18:00-02:00", closingHours: "02:00", isOvernight: true, isOpen: true };

  it("handles normal 10:00-22:00 IST hours accurately", () => {
    expect(evaluateRestaurantAvailability(normal, new Date("2026-12-24T09:59:00+05:30")).isCurrentlyOpen).toBe(false);
    expect(evaluateRestaurantAvailability(normal, new Date("2026-12-24T10:00:00+05:30")).isCurrentlyOpen).toBe(true);
    expect(evaluateRestaurantAvailability(normal, new Date("2026-12-24T15:00:00+05:30")).isCurrentlyOpen).toBe(true);
    expect(evaluateRestaurantAvailability(normal, new Date("2026-12-24T21:59:00+05:30")).isCurrentlyOpen).toBe(true);
    expect(evaluateRestaurantAvailability(normal, new Date("2026-12-24T22:00:00+05:30")).isCurrentlyOpen).toBe(false);
  });

  it("handles overnight 18:00-02:00 IST hours across midnight", () => {
    expect(evaluateRestaurantAvailability(overnight, new Date("2026-12-24T17:59:00+05:30")).isCurrentlyOpen).toBe(false);
    expect(evaluateRestaurantAvailability(overnight, new Date("2026-12-24T18:00:00+05:30")).isCurrentlyOpen).toBe(true);
    expect(evaluateRestaurantAvailability(overnight, new Date("2026-12-24T23:30:00+05:30")).isCurrentlyOpen).toBe(true);
    expect(evaluateRestaurantAvailability(overnight, new Date("2026-12-25T00:30:00+05:30")).isCurrentlyOpen).toBe(true);
    expect(evaluateRestaurantAvailability(overnight, new Date("2026-12-25T01:59:00+05:30")).isCurrentlyOpen).toBe(true);
    expect(evaluateRestaurantAvailability(overnight, new Date("2026-12-25T02:00:00+05:30")).isCurrentlyOpen).toBe(false);
    expect(evaluateRestaurantAvailability(overnight, new Date("2026-12-24T12:00:00+05:30")).isCurrentlyOpen).toBe(false);
  });

  it("handles temporarily closed and invalid hours safely", () => {
    const closed = evaluateRestaurantAvailability({ ...normal, isOpen: false }, new Date("2026-12-24T13:00:00+05:30"));
    expect(closed.isCurrentlyOpen).toBe(false);
    expect(closed.isTemporarilyClosed).toBe(true);

    const invalid = evaluateRestaurantAvailability({ openHours: "bad-hours", isOpen: true }, new Date("2026-12-24T13:00:00+05:30"));
    expect(invalid.isCurrentlyOpen).toBe(false);
  });

  it("verifies all 12 overnight venues in the official dataset", () => {
    const restaurants = JSON.parse(
      fs.readFileSync(path.join(repoRoot, "data/extracted/twiggy_genie_v1/restaurants.json"), "utf8")
    ) as Array<{ id: string; open_hours: string; is_open: boolean }>;

    const overnightVenues = restaurants.filter((r) => r.open_hours === "18:00-02:00");
    expect(overnightVenues).toHaveLength(12);

    const atMidnightIst = new Date("2026-12-25T00:30:00+05:30");
    for (const v of overnightVenues) {
      const avail = evaluateRestaurantAvailability({ openHours: v.open_hours, isOpen: v.is_open }, atMidnightIst);
      expect(avail.isOvernight).toBe(true);
      expect(avail.isCurrentlyOpen).toBe(v.is_open);
    }
  });
});

import { describe, expect, it } from "vitest";
import { calculateHaversineKm, roundDistanceKm } from "../modules/delivery/distance.service.js";
import {
  calculateDishEta,
  calculateMultiItemEta,
  calculateTravelTimeMinutes
} from "../modules/delivery/eta.service.js";

describe("distance and ETA calculations", () => {
  it("returns 0 distance for identical coordinates", () => {
    expect(calculateHaversineKm(12.9716, 77.5946, 12.9716, 77.5946)).toBe(0);
    expect(calculateTravelTimeMinutes(0, 20)).toBe(0);
  });

  it("computes expected Haversine distance and rounds only for display", () => {
    // ~5.5 km across Bengaluru
    const dist = calculateHaversineKm(12.9716, 77.5946, 13.0216, 77.5946);
    expect(dist).toBeGreaterThan(5.4);
    expect(dist).toBeLessThan(5.7);
    expect(roundDistanceKm(dist)).toBe(5.6);
  });

  it("rejects invalid coordinates", () => {
    expect(() => calculateHaversineKm(95, 77, 12, 77)).toThrow();
    expect(() => calculateHaversineKm(12, 190, 12, 77)).toThrow();
  });

  it("calculates dish ETA = prepMinutes + ceil((distanceKm / speedKmph) * 60)", () => {
    const eta = calculateDishEta(15, 5, 20);
    expect(eta.travelTimeMinutes).toBe(15);
    expect(eta.estimatedDeliveryMinutes).toBe(30);

    const over30 = calculateDishEta(15, 5.1, 20);
    expect(over30.travelTimeMinutes).toBe(16);
    expect(over30.estimatedDeliveryMinutes).toBe(31);
  });

  it("calculates multi-item ETA using concurrent prep policy", () => {
    const eta = calculateMultiItemEta([10, 22, 15], 5, 20);
    expect(eta.prepMinutes).toBe(22);
    expect(eta.travelTimeMinutes).toBe(15);
    expect(eta.estimatedDeliveryMinutes).toBe(37);
  });
});

import { DELIVERY_SPEED_KMPH_DEFAULT } from "@twiggy-genie/shared";
import { ValidationError } from "../../utils/errors.js";

export interface EtaBreakdown {
  prepMinutes: number;
  travelTimeMinutes: number;
  estimatedDeliveryMinutes: number;
}

export function getDeliverySpeedKmph(): number {
  const parsed = Number(process.env.DELIVERY_SPEED_KMPH ?? DELIVERY_SPEED_KMPH_DEFAULT);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DELIVERY_SPEED_KMPH_DEFAULT;
}

/**
 * Calculates travel time in minutes from unrounded distanceKm and speedKmph.
 */
export function calculateTravelTimeMinutes(
  distanceKm: number,
  speedKmph: number = getDeliverySpeedKmph()
): number {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) {
    throw new ValidationError("Distance must be a non-negative finite number.");
  }
  if (!Number.isFinite(speedKmph) || speedKmph <= 0) {
    throw new ValidationError("Delivery speed must be a positive finite number.");
  }
  if (distanceKm === 0) {
    return 0;
  }
  return Math.ceil((distanceKm / speedKmph) * 60);
}

/**
 * Calculates ETA for a single dish: prepMinutes + ceil((distanceKm / speedKmph) * 60).
 */
export function calculateDishEta(
  prepMinutes: number,
  distanceKm: number,
  speedKmph: number = getDeliverySpeedKmph()
): EtaBreakdown {
  if (!Number.isFinite(prepMinutes) || prepMinutes <= 0) {
    throw new ValidationError("Preparation minutes must be positive.");
  }
  const travelTimeMinutes = calculateTravelTimeMinutes(distanceKm, speedKmph);
  return {
    prepMinutes,
    travelTimeMinutes,
    estimatedDeliveryMinutes: prepMinutes + travelTimeMinutes
  };
}

/**
 * Concurrent preparation policy for multi-item orders:
 * total ETA = max(prepMinutes across items) + travelTimeMinutes.
 */
export function calculateMultiItemEta(
  prepMinutesList: readonly number[],
  distanceKm: number,
  speedKmph: number = getDeliverySpeedKmph()
): EtaBreakdown {
  if (prepMinutesList.length === 0) {
    throw new ValidationError("At least one item preparation time is required.");
  }
  const maxPrep = Math.max(...prepMinutesList);
  return calculateDishEta(maxPrep, distanceKm, speedKmph);
}

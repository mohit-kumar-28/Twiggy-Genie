import type { PrismaClient } from "@prisma/client";
import { CITY_FALLBACK_COORDINATES, type City } from "@twiggy-genie/shared";
import { NotFoundError, ValidationError } from "../../utils/errors.js";

const EARTH_RADIUS_KM = 6371;

export interface DeliveryLocationContext {
  city: City;
  latitude: number;
  longitude: number;
  isApproximate: boolean;
  addressId: string | null;
  label: string;
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function assertValidCoordinates(lat: number, lng: number): void {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new ValidationError("Invalid latitude coordinate.");
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new ValidationError("Invalid longitude coordinate.");
  }
}

/**
 * Calculates geographical distance in kilometers using the Haversine formula.
 * Preserves full floating-point precision internally.
 */
export function calculateHaversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  assertValidCoordinates(lat1, lng1);
  assertValidCoordinates(lat2, lng2);

  if (lat1 === lat2 && lng1 === lng2) {
    return 0;
  }

  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * Rounds distance only for API/UI display (1 decimal place).
 */
export function roundDistanceKm(distanceKm: number): number {
  return Math.round(distanceKm * 10) / 10;
}

/**
 * Resolves the authenticated user's delivery coordinates:
 * 1. Explicit `addressId` (must belong to `userId`)
 * 2. User's default saved address (matching target city if no explicit override, or default address)
 * 3. Deterministic `CITY_FALLBACK_COORDINATES[targetCity]` marked `isApproximate: true`.
 */
export async function resolveDeliveryLocation(
  prisma: PrismaClient,
  userId: string,
  targetCity: City,
  addressId?: string
): Promise<DeliveryLocationContext> {
  if (addressId) {
    const addr = await prisma.address.findFirst({
      where: { id: addressId, userId }
    });
    if (!addr) {
      throw new NotFoundError("Selected delivery address not found.");
    }
    return {
      city: addr.city as City,
      latitude: addr.latitude,
      longitude: addr.longitude,
      isApproximate: false,
      addressId: addr.id,
      label: addr.label
    };
  }

  const defaultAddr = await prisma.address.findFirst({
    where: { userId, isDefault: true, city: targetCity }
  });

  if (defaultAddr) {
    return {
      city: defaultAddr.city as City,
      latitude: defaultAddr.latitude,
      longitude: defaultAddr.longitude,
      isApproximate: false,
      addressId: defaultAddr.id,
      label: defaultAddr.label
    };
  }

  const fallback = CITY_FALLBACK_COORDINATES[targetCity];
  return {
    city: targetCity,
    latitude: fallback.lat,
    longitude: fallback.lng,
    isApproximate: true,
    addressId: null,
    label: fallback.referenceArea
  };
}

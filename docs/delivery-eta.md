# Twiggy Genie Delivery Distance, ETA & Availability

## Delivery Location Selection

`resolveDeliveryLocation` (`apps/server/src/modules/delivery/distance.service.ts`) resolves delivery coordinates in priority order:

1. Explicit `addressId` query parameter (verified to belong to the authenticated `userId`; returns `404` otherwise).
2. User's saved default address matching the target city.
3. Deterministic `CITY_FALLBACK_COORDINATES[city]` marked with `isApproximate: true` (never represented as a verified home address).

## Distance & ETA Formula

- **Distance**: Haversine formula (`calculateHaversineKm`) preserving full floating-point precision internally; rounded to 1 decimal place (`roundDistanceKm`) for display only.
- **Travel Speed**: Configurable via `DELIVERY_SPEED_KMPH` (default `20` km/h).
- **Travel Time**: `ceil((distanceKm / DELIVERY_SPEED_KMPH) * 60)` minutes (`0` when `distanceKm === 0`).
- **Dish ETA**: `prepMinutes + travelTimeMinutes`.
- **Restaurant ETA**: Earliest matching eligible dish ETA (`min(estimatedDeliveryMinutes)`).
- **Multi-Item Policy**: `calculateMultiItemEta` uses concurrent preparation (`max(prepMinutes) + travelTimeMinutes`).

## Restaurant Opening Hours & Overnight Support

- Evaluated in **India Standard Time (`Asia/Kolkata`)** via `evaluateRestaurantAvailability` (`apps/server/src/modules/availability/restaurantHours.service.ts`) with an injectable clock (`now?: Date`).
- **Normal windows** (e.g., `10:00-23:00`): open when `currentMin >= openMin && currentMin < closeMin`.
- **Overnight windows** (e.g., `18:00-02:00`, 12 venues in dataset): open when `currentMin >= openMin || currentMin < closeMin`.
- Closing boundary is exclusive (`02:00` and `23:00` are closed). When closed, `nextOpeningTime` reports the next opening hour if `isOpen` is true.

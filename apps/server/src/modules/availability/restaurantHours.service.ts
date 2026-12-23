export interface RestaurantAvailability {
  isCurrentlyOpen: boolean;
  isTemporarilyClosed: boolean;
  openingTime: string | null;
  closingTime: string | null;
  isOvernight: boolean;
  nextOpeningTime: string | null;
  reason: string | null;
}

const IST_TIME_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false
});

/**
 * Extracts minutes since midnight (0..1439) in Asia/Kolkata (IST) for any Date.
 */
export function getIstMinutesOfDay(now: Date = new Date()): number {
  const parts = IST_TIME_FORMATTER.formatToParts(now);
  const hourPart = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minutePart = parts.find((p) => p.type === "minute")?.value ?? "00";
  const hour = Number(hourPart) % 24;
  const minute = Number(minutePart);
  return hour * 60 + minute;
}

function parseTimeToMinutes(hhmm: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

/**
 * Evaluates whether a restaurant is currently open in IST (`Asia/Kolkata`),
 * supporting both same-day (e.g. 10:00-23:00) and overnight (e.g. 18:00-02:00) windows.
 * Uses an injectable `now` clock for deterministic testing.
 */
export function evaluateRestaurantAvailability(
  restaurant: {
    openHours: string;
    closingHours?: string;
    isOvernight?: boolean;
    isOpen: boolean;
  },
  now: Date = new Date()
): RestaurantAvailability {
  if (!restaurant.isOpen) {
    return {
      isCurrentlyOpen: false,
      isTemporarilyClosed: true,
      openingTime: restaurant.openHours.split("-")[0]?.trim() ?? null,
      closingTime: restaurant.closingHours ?? restaurant.openHours.split("-")[1]?.trim() ?? null,
      isOvernight: Boolean(restaurant.isOvernight),
      nextOpeningTime: null,
      reason: "Restaurant is currently marked closed."
    };
  }

  const windowMatch = /^(\d{2}:\d{2})-(\d{2}:\d{2})$/.exec(restaurant.openHours.trim());
  if (!windowMatch) {
    return {
      isCurrentlyOpen: false,
      isTemporarilyClosed: false,
      openingTime: null,
      closingTime: null,
      isOvernight: false,
      nextOpeningTime: null,
      reason: "Invalid operating hours."
    };
  }

  const openStr = windowMatch[1];
  const closeStr = windowMatch[2];
  const openMin = parseTimeToMinutes(openStr);
  const closeMin = parseTimeToMinutes(closeStr);

  if (openMin === null || closeMin === null) {
    return {
      isCurrentlyOpen: false,
      isTemporarilyClosed: false,
      openingTime: null,
      closingTime: null,
      isOvernight: false,
      nextOpeningTime: null,
      reason: "Invalid operating hours."
    };
  }

  const isOvernight = closeMin <= openMin;
  const currentMin = getIstMinutesOfDay(now);

  // Closing boundary is exclusive (e.g. 22:00 -> closed, 02:00 -> closed)
  const isWithinWindow = isOvernight
    ? currentMin >= openMin || currentMin < closeMin
    : currentMin >= openMin && currentMin < closeMin;

  return {
    isCurrentlyOpen: isWithinWindow,
    isTemporarilyClosed: false,
    openingTime: openStr,
    closingTime: closeStr,
    isOvernight,
    nextOpeningTime: isWithinWindow ? null : openStr,
    reason: isWithinWindow ? null : `Opens at ${openStr} IST.`
  };
}

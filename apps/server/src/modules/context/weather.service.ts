import { CITY_FALLBACK_COORDINATES, normalizeCity, type City } from "@twiggy-genie/shared";

export type WeatherCondition = "RAIN" | "HOT" | "COOL" | "CLEAR";

export interface CityWeatherSnapshot {
  city: City;
  temperatureC: number;
  apparentTemperatureC: number | null;
  precipitationMm: number;
  humidityPercent: number | null;
  condition: WeatherCondition;
  observedAt: string;
  provider: string;
  attribution: string;
  stale: boolean;
}

export interface WeatherLookupResult {
  weatherAvailable: boolean;
  weather: CityWeatherSnapshot | null;
  fromCache: boolean;
  errorReason?: string;
}

interface CacheEntry {
  snapshot: CityWeatherSnapshot;
  expiresAtMs: number;
}

const weatherCache = new Map<City, CacheEntry>();
const inFlightRequests = new Map<City, Promise<WeatherLookupResult>>();

export function clearWeatherCache(): void {
  weatherCache.clear();
  inFlightRequests.clear();
}

export function classifyOpenMeteoWeather(params: {
  temperatureC: number;
  precipitationMm: number;
  weatherCode: number;
}): WeatherCondition {
  // WMO weather codes >= 51 indicate drizzle, rain, showers, or thunderstorm
  if (params.precipitationMm > 0.2 || params.weatherCode >= 51) {
    return "RAIN";
  }
  if (params.temperatureC >= 31) {
    return "HOT";
  }
  if (params.temperatureC <= 20) {
    return "COOL";
  }
  return "CLEAR";
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export async function getCityWeather(
  rawCity: string,
  options: {
    now?: Date;
    fetchFn?: FetchLike;
    cacheTtlSeconds?: number;
    timeoutMs?: number;
  } = {}
): Promise<WeatherLookupResult> {
  const weatherEnabled = (process.env.WEATHER_ENABLED ?? "true").toLowerCase() !== "false";
  if (!weatherEnabled) {
    return { weatherAvailable: false, weather: null, fromCache: false, errorReason: "WEATHER_DISABLED" };
  }

  const city = normalizeCity(rawCity);
  if (!city) {
    return { weatherAvailable: false, weather: null, fromCache: false, errorReason: "UNSUPPORTED_CITY" };
  }

  const now = options.now ?? new Date();
  const cached = weatherCache.get(city);
  if (cached && now.getTime() < cached.expiresAtMs) {
    return { weatherAvailable: true, weather: cached.snapshot, fromCache: true };
  }

  const existingFlight = inFlightRequests.get(city);
  if (existingFlight) {
    return existingFlight;
  }

  const ttlSec =
    options.cacheTtlSeconds ?? Number.parseInt(process.env.WEATHER_CACHE_TTL_SECONDS ?? "900", 10);
  const timeoutMs =
    options.timeoutMs ?? Number.parseInt(process.env.WEATHER_REQUEST_TIMEOUT_MS ?? "5000", 10);
  const fetchFn = options.fetchFn ?? fetch;

  const flight = (async (): Promise<WeatherLookupResult> => {
    const coords = CITY_FALLBACK_COORDINATES[city];
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lng}` +
      `&current=temperature_2m,apparent_temperature,precipitation,weather_code,relative_humidity_2m&timezone=Asia%2FKolkata`;

    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await fetchFn(url, { signal: ac.signal });
      if (!res.ok) {
        return {
          weatherAvailable: false,
          weather: null,
          fromCache: false,
          errorReason: `HTTP_${res.status}`
        };
      }
      const data = (await res.json()) as {
        current?: {
          time?: string;
          temperature_2m?: number;
          apparent_temperature?: number;
          precipitation?: number;
          weather_code?: number;
          relative_humidity_2m?: number;
        };
      };

      const cur = data?.current;
      if (
        !cur ||
        typeof cur.temperature_2m !== "number" ||
        !Number.isFinite(cur.temperature_2m)
      ) {
        return {
          weatherAvailable: false,
          weather: null,
          fromCache: false,
          errorReason: "INVALID_WEATHER_PAYLOAD"
        };
      }

      const precipitationMm = typeof cur.precipitation === "number" ? cur.precipitation : 0;
      const weatherCode = typeof cur.weather_code === "number" ? cur.weather_code : 0;
      const snapshot: CityWeatherSnapshot = {
        city,
        temperatureC: Math.round(cur.temperature_2m * 10) / 10,
        apparentTemperatureC:
          typeof cur.apparent_temperature === "number"
            ? Math.round(cur.apparent_temperature * 10) / 10
            : null,
        precipitationMm,
        humidityPercent:
          typeof cur.relative_humidity_2m === "number" ? cur.relative_humidity_2m : null,
        condition: classifyOpenMeteoWeather({
          temperatureC: cur.temperature_2m,
          precipitationMm,
          weatherCode
        }),
        observedAt: cur.time ?? now.toISOString(),
        provider: "open-meteo",
        attribution: "Weather data by Open-Meteo.com",
        stale: false
      };

      weatherCache.set(city, {
        snapshot,
        expiresAtMs: now.getTime() + ttlSec * 1000
      });

      return { weatherAvailable: true, weather: snapshot, fromCache: false };
    } catch (err) {
      if (cached) {
        return {
          weatherAvailable: true,
          weather: { ...cached.snapshot, stale: true },
          fromCache: true,
          errorReason: err instanceof Error ? err.message : "WEATHER_ERROR"
        };
      }
      return {
        weatherAvailable: false,
        weather: null,
        fromCache: false,
        errorReason: (err as { name?: string })?.name === "AbortError" ? "TIMEOUT" : "UNAVAILABLE"
      };
    } finally {
      clearTimeout(timer);
      inFlightRequests.delete(city);
    }
  })();

  inFlightRequests.set(city, flight);
  return flight;
}

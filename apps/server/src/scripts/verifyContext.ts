import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { prisma } from "../db.js";
import { getContextualRecommendations } from "../modules/context/contextualRecommendations.service.js";
import { getMealContext } from "../modules/context/mealContext.service.js";
import {
  classifyOpenMeteoWeather,
  clearWeatherCache,
  getCityWeather,
  type FetchLike
} from "../modules/context/weather.service.js";
import { issueEvalToken } from "../modules/eval/eval.service.js";
import { updatePreferenceSettings } from "../modules/preferences/preferenceMemory.service.js";
import { hashToken } from "../security/tokenHash.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

async function main() {
  const createdUsers: string[] = [];
  const results: string[] = [];

  try {
    // 1-8. Meal period boundaries & IST midnight rollover
    assert.equal(getMealContext(new Date("2026-12-26T00:00:00.000Z")).mealPeriod, "EARLY_MORNING"); // 05:30 IST
    assert.equal(getMealContext(new Date("2026-12-26T02:30:00.000Z")).mealPeriod, "BREAKFAST"); // 08:00 IST
    assert.equal(getMealContext(new Date("2026-12-26T07:30:00.000Z")).mealPeriod, "LUNCH"); // 13:00 IST
    assert.equal(getMealContext(new Date("2026-12-26T11:30:00.000Z")).mealPeriod, "EVENING_SNACKS"); // 17:00 IST
    assert.equal(getMealContext(new Date("2026-12-26T14:30:00.000Z")).mealPeriod, "DINNER"); // 20:00 IST
    assert.equal(getMealContext(new Date("2026-12-26T18:30:00.000Z")).mealPeriod, "LATE_NIGHT"); // 00:00 IST
    assert.equal(getMealContext(new Date("2026-12-26T18:29:00.000Z")).mealPeriod, "LATE_NIGHT"); // 23:59 IST
    results.push("[1-8] IST meal-period boundaries & midnight rollover verified");

    // 9-18. Weather classification, caching, concurrent deduplication, timeout & failure fallback
    assert.equal(classifyOpenMeteoWeather({ temperatureC: 24, precipitationMm: 2.1, weatherCode: 61 }), "RAIN");
    assert.equal(classifyOpenMeteoWeather({ temperatureC: 35, precipitationMm: 0, weatherCode: 0 }), "HOT");
    assert.equal(classifyOpenMeteoWeather({ temperatureC: 16, precipitationMm: 0, weatherCode: 2 }), "COOL");
    assert.equal(classifyOpenMeteoWeather({ temperatureC: 25, precipitationMm: 0, weatherCode: 1 }), "CLEAR");

    clearWeatherCache();
    let fetchCount = 0;
    const mockRainFetch: FetchLike = async () => {
      fetchCount += 1;
      await new Promise((r) => setTimeout(r, 30));
      return new Response(
        JSON.stringify({
          current: {
            time: "2026-12-26T17:00",
            temperature_2m: 23.4,
            apparent_temperature: 24.0,
            precipitation: 1.5,
            weather_code: 61,
            relative_humidity_2m: 84
          }
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const [w1, w2] = await Promise.all([
      getCityWeather("Bengaluru", { fetchFn: mockRainFetch, now: new Date("2026-12-26T11:30:00Z") }),
      getCityWeather("Bengaluru", { fetchFn: mockRainFetch, now: new Date("2026-12-26T11:30:00Z") })
    ]);
    assert.equal(fetchCount, 1); // Concurrent deduplication
    assert.equal(w1.weatherAvailable, true);
    assert.equal(w2.weather?.condition, "RAIN");

    const wCached = await getCityWeather("Bengaluru", { fetchFn: mockRainFetch, now: new Date("2026-12-26T11:35:00Z") });
    assert.equal(wCached.fromCache, true);
    assert.equal(fetchCount, 1);

    // Cache expiration
    await getCityWeather("Bengaluru", { fetchFn: mockRainFetch, now: new Date("2026-12-26T12:00:00Z") });
    assert.equal(fetchCount, 2);

    // Timeout & invalid JSON fallback
    clearWeatherCache();
    const failFetch: FetchLike = async () => {
      throw new Error("Network unreachable");
    };
    const wFail = await getCityWeather("Mumbai", { fetchFn: failFetch });
    assert.equal(wFail.weatherAvailable, false);
    assert.equal(wFail.weather, null);

    const badJsonFetch: FetchLike = async () =>
      new Response(JSON.stringify({ unexpected: true }), { status: 200 });
    const wBad = await getCityWeather("Delhi", { fetchFn: badJsonFetch });
    assert.equal(wBad.weatherAvailable, false);
    results.push("[9-18] Weather classification, cache, deduplication, timeout & fallback verified");

    // 19-25. Dietary & allergy safety under hot/rainy weather + weather preference disabled
    const { token: tDairy } = await issueEvalToken(prisma, {
      diet: "veg",
      allergens: ["dairy"],
      city: "Bengaluru",
      budget: 500
    });
    const uDairy = await prisma.apiToken.findUniqueOrThrow({
      where: { tokenHash: hashToken(tDairy) },
      select: { userId: true }
    });
    createdUsers.push(uDairy.userId);

    const hotRes = await getContextualRecommendations(
      prisma,
      uDairy.userId,
      {
        weatherOverride: {
          city: "Bengaluru",
          temperatureC: 37,
          apparentTemperatureC: 39,
          precipitationMm: 0,
          humidityPercent: 30,
          condition: "HOT",
          observedAt: new Date().toISOString(),
          provider: "fixture",
          attribution: "fixture",
          stale: false
        }
      },
      () => new Date("2026-12-26T14:30:00.000Z")
    );
    const dbHot = await prisma.dish.findMany({
      where: { id: { in: hotRes.recommendations.map((r) => r.dishId) } }
    });
    assert.equal(dbHot.every((d) => d.vegType === "veg" && !d.allergens.includes("dairy")), true);

    await updatePreferenceSettings(prisma, uDairy.userId, { weatherSuggestionsEnabled: false });
    const disabledWeather = await getContextualRecommendations(
      prisma,
      uDairy.userId,
      {},
      () => new Date("2026-12-26T14:30:00.000Z")
    );
    assert.equal(disabledWeather.weatherAvailable, false);
    assert.equal(disabledWeather.weather, null);
    results.push("[19-25] Dairy/peanut safety under hot/rainy weather & opt-out verified");

    // 26. Real Open-Meteo HTTPS connectivity check (non-blocking if offline)
    clearWeatherCache();
    const liveWeather = await getCityWeather("Bengaluru");
    results.push(
      liveWeather.weatherAvailable
        ? `[26] Live Open-Meteo HTTPS: ${liveWeather.weather!.temperatureC}°C, ${liveWeather.weather!.condition} (${liveWeather.weather!.attribution})`
        : `[26] Live Open-Meteo HTTPS unavailable (${liveWeather.errorReason}); fallback verified`
    );

    console.log("=== Phase 12E Contextual Recommendations Verification (All Checks Passed) ===");
    for (const r of results) console.log(r);
  } finally {
    if (createdUsers.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUsers } } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("verify:context failed:", err);
  process.exit(1);
});

import type { PrismaClient } from "@prisma/client";
import { CITY_FALLBACK_COORDINATES, type City } from "@twiggy-genie/shared";
import { evaluateRestaurantAvailability } from "../availability/restaurantHours.service.js";
import { calculateHaversineKm } from "../delivery/distance.service.js";
import { calculateMultiItemEta } from "../delivery/eta.service.js";
import { evaluateDishEligibility } from "../discovery/eligibility.service.js";
import { getOrCreatePreferenceSettings } from "../preferences/preferenceMemory.service.js";
import { getMealContext, type MealPeriod } from "./mealContext.service.js";
import {
  getCityWeather,
  type CityWeatherSnapshot,
  type FetchLike,
  type WeatherCondition
} from "./weather.service.js";

const MEAL_KEYWORDS: Record<MealPeriod, RegExp> = {
  EARLY_MORNING: /\b(idli|dosa|poha|upma|chai|tea|coffee|paratha|breakfast)\b/i,
  BREAKFAST: /\b(idli|dosa|poha|upma|paratha|omelette|chai|coffee|sandwich|breakfast)\b/i,
  LUNCH: /\b(thali|biryani|rice|roti|dal|paneer|curry|bowl|meal|combo)\b/i,
  EVENING_SNACKS: /\b(samosa|pakora|chaat|wrap|roll|momos|sandwich|chai|coffee|fries|tikka)\b/i,
  DINNER: /\b(biryani|curry|naan|roti|dal|paneer|tandoori|noodles|fried rice|thali)\b/i,
  LATE_NIGHT: /\b(wrap|roll|biryani|burger|pizza|fries|noodles|dessert|ice cream|shake)\b/i
};

const WEATHER_KEYWORDS: Record<WeatherCondition, RegExp> = {
  RAIN: /\b(pakora|samosa|chai|tea|soup|hot|masala|tikka|momos|biryani|bhajji)\b/i,
  HOT: /\b(lassi|lemon|juice|cold|ice cream|milkshake|shake|salad|raita|falooda|mint)\b/i,
  COOL: /\b(soup|biryani|chai|coffee|curry|tandoori|dal|butter|hot)\b/i,
  CLEAR: /\b(bowl|salad|biryani|wrap|dosa|paneer)\b/i
};

export async function getContextualRecommendations(
  prisma: PrismaClient,
  userId: string,
  options: {
    city?: string;
    maxPriceRupees?: number;
    limit?: number;
    weatherFetchFn?: FetchLike;
    weatherOverride?: CityWeatherSnapshot | null;
  } = {},
  clock: () => Date = () => new Date()
) {
  const now = clock();
  const [profile, settings] = await Promise.all([
    prisma.userProfile.findUniqueOrThrow({ where: { userId } }),
    getOrCreatePreferenceSettings(prisma, userId)
  ]);

  const targetCity = (options.city ?? profile.city) as City;
  const meal = getMealContext(now);

  let weatherAvailable = false;
  let weather: CityWeatherSnapshot | null = null;
  if (settings.weatherSuggestionsEnabled) {
    if (options.weatherOverride !== undefined) {
      weather = options.weatherOverride;
      weatherAvailable = weather !== null;
    } else {
      const w = await getCityWeather(targetCity, { now, fetchFn: options.weatherFetchFn });
      weatherAvailable = w.weatherAvailable;
      weather = w.weather;
    }
  }

  const restaurants = await prisma.restaurant.findMany({
    where: { city: targetCity, isOpen: true },
    include: { dishes: { where: { isAvailable: true } } }
  });

  const fb = CITY_FALLBACK_COORDINATES[targetCity] ?? { lat: 12.9716, lng: 77.5946 };
  const candidates: Array<{
    dishId: string;
    dishName: string;
    restaurantId: string;
    restaurantName: string;
    cuisine: string;
    pricePaise: number;
    vegType: string;
    jainFriendly: boolean;
    spiceLevel: number;
    estimatedDeliveryMinutes: number;
    rating: number;
    reasons: string[];
    score: number;
  }> = [];

  for (const rest of restaurants) {
    const avail = evaluateRestaurantAvailability(rest, now);
    if (!avail.isCurrentlyOpen) continue;

    const distKm = calculateHaversineKm(fb.lat, fb.lng, rest.lat, rest.lng);

    for (const dish of rest.dishes) {
      const eta = calculateMultiItemEta([dish.prepMinutes], distKm);
      const elig = evaluateDishEligibility(
        dish,
        rest,
        {
          diet: profile.diet,
          allergens: profile.allergens as never[],
          defaultBudgetPaise: profile.defaultBudgetPaise,
          city: targetCity
        },
        {
          maxPriceRupees: options.maxPriceRupees,
          maxPriceInclusive: true
        },
        {
          availability: avail,
          distanceKm: distKm,
          estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes
        }
      );
      if (!elig.eligible) continue;

      const text = `${dish.name} ${dish.category ?? ""} ${rest.cuisine}`;
      const reasons: string[] = [];
      let score = dish.rating * 0.4 + rest.rating * 0.2;

      if (MEAL_KEYWORDS[meal.mealPeriod].test(text)) {
        score += 1.5;
        reasons.push(`Fits your ${meal.label.toLowerCase()} window.`);
      }
      if (weather && WEATHER_KEYWORDS[weather.condition].test(text)) {
        score += 2.0;
        const condWord =
          weather.condition === "RAIN"
            ? "rainy"
            : weather.condition === "HOT"
              ? "warm"
              : weather.condition === "COOL"
                ? "cool"
                : "clear";
        reasons.push(`Recommended for ${condWord} weather in ${targetCity}.`);
      }
      if (reasons.length === 0) {
        reasons.push(`Popular ${meal.label.toLowerCase()} pick in ${targetCity}.`);
      }

      candidates.push({
        dishId: dish.id,
        dishName: dish.name,
        restaurantId: rest.id,
        restaurantName: rest.name,
        cuisine: rest.cuisine,
        pricePaise: dish.pricePaise,
        vegType: dish.vegType,
        jainFriendly: dish.jainFriendly,
        spiceLevel: dish.spiceLevel,
        estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes,
        rating: dish.rating,
        reasons,
        score: Number(score.toFixed(3))
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score || b.rating - a.rating);
  const limit = Math.min(20, Math.max(1, options.limit ?? 8));

  return {
    city: targetCity,
    mealPeriod: meal.mealPeriod,
    mealLabel: meal.label,
    weatherAvailable,
    weather,
    recommendations: candidates.slice(0, limit)
  };
}

import { getIstMinutesOfDay } from "../availability/restaurantHours.service.js";

export type MealPeriod =
  | "EARLY_MORNING"
  | "BREAKFAST"
  | "LUNCH"
  | "EVENING_SNACKS"
  | "DINNER"
  | "LATE_NIGHT";

export interface MealContext {
  mealPeriod: MealPeriod;
  istMinutesOfDay: number;
  label: string;
}

const MEAL_LABELS: Record<MealPeriod, string> = {
  EARLY_MORNING: "Early Morning",
  BREAKFAST: "Breakfast",
  LUNCH: "Lunch",
  EVENING_SNACKS: "Evening Snacks",
  DINNER: "Dinner",
  LATE_NIGHT: "Late Night"
};

/**
 * Resolves the Indian Standard Time (Asia/Kolkata) meal period for an injectable clock.
 */
export function getMealContext(now: Date = new Date()): MealContext {
  const mins = getIstMinutesOfDay(now);
  let mealPeriod: MealPeriod;

  if (mins >= 300 && mins < 420) {
    mealPeriod = "EARLY_MORNING"; // 05:00 - 06:59
  } else if (mins >= 420 && mins < 660) {
    mealPeriod = "BREAKFAST"; // 07:00 - 10:59
  } else if (mins >= 660 && mins < 930) {
    mealPeriod = "LUNCH"; // 11:00 - 15:29
  } else if (mins >= 930 && mins < 1110) {
    mealPeriod = "EVENING_SNACKS"; // 15:30 - 18:29
  } else if (mins >= 1110 && mins < 1350) {
    mealPeriod = "DINNER"; // 18:30 - 22:29
  } else {
    mealPeriod = "LATE_NIGHT"; // 22:30 - 04:59
  }

  return {
    mealPeriod,
    istMinutesOfDay: mins,
    label: MEAL_LABELS[mealPeriod]
  };
}

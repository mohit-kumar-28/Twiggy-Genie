import { describe, expect, it } from "vitest";
import {
  formatInrFromPaise,
  isDishCompatibleWithAllergens,
  isDishCompatibleWithDiet,
  normalizeAllergens,
  normalizeCity,
  paiseToRupees,
  rupeesToPaise
} from "@twiggy-genie/shared";

describe("dietary preference and allergen compatibility", () => {
  const vegDish = { vegType: "veg", jainFriendly: false, allergens: [] as string[] };
  const jainDish = { vegType: "veg", jainFriendly: true, allergens: [] as string[] };
  const eggDish = { vegType: "egg", jainFriendly: false, allergens: ["egg"] };
  const nonVegDish = { vegType: "nonveg", jainFriendly: false, allergens: ["shellfish"] };
  const peanutDish = { vegType: "veg", jainFriendly: true, allergens: ["peanut"] };

  it("enforces veg diet strictly (excludes egg and nonveg)", () => {
    expect(isDishCompatibleWithDiet(vegDish, "veg")).toBe(true);
    expect(isDishCompatibleWithDiet(jainDish, "veg")).toBe(true);
    expect(isDishCompatibleWithDiet(eggDish, "veg")).toBe(false);
    expect(isDishCompatibleWithDiet(nonVegDish, "veg")).toBe(false);
  });

  it("enforces jain diet strictly (excludes non-jain veg, egg, nonveg)", () => {
    expect(isDishCompatibleWithDiet(jainDish, "jain")).toBe(true);
    expect(isDishCompatibleWithDiet(vegDish, "jain")).toBe(false);
    expect(isDishCompatibleWithDiet(eggDish, "jain")).toBe(false);
    expect(isDishCompatibleWithDiet(nonVegDish, "jain")).toBe(false);
  });

  it("enforces eggetarian diet (permits veg and egg, excludes meat)", () => {
    expect(isDishCompatibleWithDiet(vegDish, "eggetarian")).toBe(true);
    expect(isDishCompatibleWithDiet(eggDish, "eggetarian")).toBe(true);
    expect(isDishCompatibleWithDiet(nonVegDish, "eggetarian")).toBe(false);
  });

  it("enforces nonveg diet subject to allergen restrictions", () => {
    expect(isDishCompatibleWithDiet(nonVegDish, "nonveg")).toBe(true);
    expect(isDishCompatibleWithAllergens(nonVegDish, ["shellfish"])).toBe(false);
    expect(isDishCompatibleWithAllergens(peanutDish, ["peanut"])).toBe(false);
    expect(isDishCompatibleWithAllergens({ allergens: null }, ["peanut"])).toBe(false);
  });

  it("normalizes allergen aliases, deduplicates, keeps peanut and tree_nut separate, and rejects unknowns", () => {
    expect(
      normalizeAllergens([" Peanuts ", "tree nuts", "EGGS", "milk", "soya", "peanut"])
    ).toEqual(["peanut", "tree_nut", "egg", "dairy", "soy"]);
    expect(() => normalizeAllergens(["mystery_spice"])).toThrow(/Unsupported allergen/);
  });

  it("normalizes supported city aliases and rejects unsupported cities", () => {
    expect(normalizeCity(" bangalore ")).toBe("Bengaluru");
    expect(normalizeCity("Bombay")).toBe("Mumbai");
    expect(() => normalizeCity("Jaipur")).toThrow(/Unsupported city/);
  });

  it("converts rupees to integer paise accurately", () => {
    expect(rupeesToPaise(500)).toBe(50000);
    expect(rupeesToPaise(299.5)).toBe(29950);
    expect(paiseToRupees(75000)).toBe(750);
    expect(formatInrFromPaise(29950)).toContain("299.5");
    expect(() => rupeesToPaise(-1)).toThrow();
    expect(() => rupeesToPaise(10.123)).toThrow();
  });
});

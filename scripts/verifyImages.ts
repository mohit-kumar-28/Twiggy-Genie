import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FOOD_IMAGE_MANIFEST } from "../apps/web/src/lib/foodImageManifest.ts";
import { DISCOVER_CATEGORIES, resolveFoodImage } from "../apps/web/src/lib/foodImageResolver.ts";

interface DatasetDish {
  id?: string;
  dish_id?: string;
  restaurant_id: string;
  name: string;
  veg_type?: string;
  jain_friendly?: boolean;
  allergens?: string[];
  category?: string;
}

interface DatasetRestaurant {
  id?: string;
  restaurant_id?: string;
  cuisine: string;
}

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const imageDir = path.join(rootDir, "apps", "web", "public", "images", "food");
const dishesPath = path.join(rootDir, "data", "extracted", "twiggy_genie_v1", "dishes.json");
const restaurantsPath = path.join(rootDir, "data", "extracted", "twiggy_genie_v1", "restaurants.json");

const files = fs.readdirSync(imageDir);
let totalBytes = 0;
const photoFiles: Array<{ file: string; kb: number }> = [];
const svgFiles: Array<{ file: string; kb: number }> = [];

for (const file of files) {
  const full = path.join(imageDir, file);
  const stat = fs.statSync(full);
  totalBytes += stat.size;
  const kb = Number((stat.size / 1024).toFixed(1));
  if (file.endsWith(".svg")) svgFiles.push({ file, kb });
  else photoFiles.push({ file, kb });
}

const largest = [...photoFiles, ...svgFiles]
  .sort((a, b) => b.kb - a.kb)
  .slice(0, 5);

const dishes: DatasetDish[] = JSON.parse(fs.readFileSync(dishesPath, "utf8"));
const restaurants: DatasetRestaurant[] = JSON.parse(fs.readFileSync(restaurantsPath, "utf8"));
const restCuisine = new Map<string, string>();
for (const r of restaurants) {
  restCuisine.set(r.restaurant_id ?? r.id ?? "", r.cuisine);
}

const tierCounts = { exact: 0, family: 0, category: 0, neutral: 0 };
const brokenAssets = new Set<string>();
const dietaryMismatches: Array<{ dish: string; vegType: string; slug: string }> = [];

for (const d of dishes) {
  const cuisine = restCuisine.get(d.restaurant_id) ?? null;
  const resolved = resolveFoodImage({
    dishName: d.name,
    category: d.category ?? null,
    cuisine,
    vegType: d.veg_type ?? null,
    jainFriendly: Boolean(d.jain_friendly),
    knownAllergens: d.allergens ?? []
  });

  tierCounts[resolved.tier]++;
  const relPath = resolved.src.replace(/^\/+/, "");
  const absPath = path.join(rootDir, "apps", "web", "public", relPath);
  if (!fs.existsSync(absPath)) {
    brokenAssets.add(resolved.src);
  }

  const manifestEntry = FOOD_IMAGE_MANIFEST[resolved.slug];
  const vegType = d.veg_type ?? "veg";
  const jain = Boolean(d.jain_friendly);
  if (!manifestEntry) {
    brokenAssets.add(`manifest:${resolved.slug}`);
  } else if (
    (jain && !manifestEntry.dietSafe.includes("jain")) ||
    (vegType === "veg" && !manifestEntry.dietSafe.includes("veg"))
  ) {
    dietaryMismatches.push({ dish: d.name, vegType: jain ? "jain" : vegType, slug: resolved.slug });
  }
}

for (const cat of DISCOVER_CATEGORIES) {
  const abs = path.join(rootDir, "apps", "web", "public", cat.imageSrc.replace(/^\/+/, ""));
  if (!fs.existsSync(abs)) {
    brokenAssets.add(cat.imageSrc);
  }
}

const report = {
  totalLocalImageAssets: files.length,
  uniquePhotographs: photoFiles.length,
  uniqueIllustrations: svgFiles.length,
  actualResolvedDishCount: dishes.length,
  exactDishMatches: tierCounts.exact,
  dishFamilyMatches: tierCounts.family,
  categoryFallbackMatches: tierCounts.category,
  neutralFallbackMatches: tierCounts.neutral,
  exactPlusFamilyCoveragePct: Number(
    (((tierCounts.exact + tierCounts.family) / dishes.length) * 100).toFixed(2)
  ),
  placeholderPct: Number(((svgFiles.length / Math.max(1, files.length)) * 100).toFixed(2)),
  brokenOrMissingAssets: [...brokenAssets],
  dietaryImageMismatches: dietaryMismatches.length,
  largestImageFiles: largest,
  totalImageSizeMb: Number((totalBytes / (1024 * 1024)).toFixed(2))
};

console.log("=== Twiggy Genie Food Image Asset Verification ===");
console.log(JSON.stringify(report, null, 2));

if (brokenAssets.size > 0 || dietaryMismatches.length > 0) {
  process.exit(1);
}

import { getCuisineImageDataUri } from "./cuisineVisuals";
import { FOOD_IMAGE_MANIFEST, getFoodAssetUrl } from "./foodImageManifest";

export interface FoodImageInput {
  dishName?: string;
  category?: string | null;
  cuisine?: string | null;
  vegType?: string | null;
  jainFriendly?: boolean;
  knownAllergens?: string[];
  avoidAllergens?: string[];
}

export type FoodImageResolutionTier =
  | "exact"
  | "family"
  | "category"
  | "neutral";

export interface ResolvedFoodImage {
  slug: string;
  src: string;
  fallbackSrc: string;
  alt: string;
  isRepresentativeNote: string;
  tier: FoodImageResolutionTier;
  kind: "photo" | "illustration";
}

export function normalizeDishTitle(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(combo|regular|large|special|mini|family|plate|half|full)\b/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const EXACT_NORMALIZED_SLUGS: Record<string, string> = {
  "masala dosa": "south-indian-dosa",
  "mysore masala dosa": "mysore-masala-dosa",
  "plain dosa": "south-indian-dosa",
  "idli sambar": "idli-sambar",
  "medu vada": "medu-vada",
  "rava upma": "rava-upma",
  "uttapam": "uttapam",
  "pongal": "pongal",
  "lemon rice": "lemon-rice",
  "jeera rice": "jeera-rice",
  "paneer butter masala": "paneer-butter-masala",
  "kadai paneer": "kadai-paneer",
  "palak paneer": "palak-paneer",
  "paneer tikka salad": "paneer-tikka",
  "paneer tikka": "paneer-tikka",
  "chilli paneer": "paneer-dish",
  "dal makhani": "dal-makhani",
  "chole bhature": "chole-bhature",
  "aloo paratha": "aloo-paratha",
  "veg thali": "veg-thali",
  "veg thali coastal": "veg-thali",
  "butter chicken": "butter-chicken",
  "rogan josh": "rogan-josh",
  "chettinad chicken": "chettinad-chicken",
  "chicken 65": "chicken-65",
  "hyderabadi chicken biryani": "hyderabadi-chicken-biryani",
  "veg dum biryani": "biryani",
  "paneer biryani": "biryani",
  "mutton biryani": "mutton-biryani",
  "egg biryani": "egg-biryani",
  "veg hakka noodles": "chinese-noodles",
  "hakka noodles": "chinese-noodles",
  "schezwan fried rice": "fried-rice",
  "egg fried rice": "egg-fried-rice",
  "veg manchurian": "manchurian",
  "kung pao chicken": "kung-pao-chicken",
  "chicken kathi roll": "kathi-roll",
  "pav bhaji": "pav-bhaji",
  "pani puri": "pani-puri",
  "vada pav": "vada-pav",
  "dabeli": "dabeli",
  "bhel puri": "bhel-puri",
  "sprouts chaat": "healthy-salad",
  "quinoa salad": "healthy-salad",
  "millet khichdi": "khichdi-bowl",
  "grilled chicken bowl": "chicken-65",
  "gulab jamun": "desserts-gulab-jamun",
  "rasmalai": "rasmalai",
  "fruit custard": "fruit-custard",
  "chocolate brownie": "chocolate-brownie",
  "peanut chikki": "peanut-chikki",
  "fish fry": "fish-fry",
  "prawn curry": "prawn-curry",
  "crab masala": "crab-masala",
  "samosa": "samosa",
  "jalebi": "jalebi",
  "masala chai": "masala-chai",
  "filter coffee": "filter-coffee"
};

const CUISINE_SAFE_SLUG: Record<string, { veg: string; jain: string; egg: string; nonveg: string }> = {
  "South Indian": { veg: "south-indian-dosa", jain: "idli-sambar", egg: "south-indian-dosa", nonveg: "chettinad-chicken" },
  "North Indian": { veg: "paneer-butter-masala", jain: "palak-paneer", egg: "dal-makhani", nonveg: "butter-chicken" },
  Biryani: { veg: "biryani", jain: "biryani", egg: "egg-biryani", nonveg: "hyderabadi-chicken-biryani" },
  Chinese: { veg: "chinese-noodles", jain: "chinese-noodles", egg: "egg-fried-rice", nonveg: "kung-pao-chicken" },
  "Street Food": { veg: "pav-bhaji", jain: "pani-puri", egg: "vada-pav", nonveg: "kathi-roll" },
  Healthy: { veg: "healthy-salad", jain: "khichdi-bowl", egg: "healthy-salad", nonveg: "chicken-65" },
  Desserts: { veg: "desserts-gulab-jamun", jain: "rasmalai", egg: "chocolate-brownie", nonveg: "desserts-gulab-jamun" },
  Seafood: { veg: "veg-thali", jain: "veg-thali", egg: "veg-thali", nonveg: "prawn-curry" }
};

function isSlugDietSafe(slug: string, vegType: string | null | undefined, jainFriendly: boolean | undefined): boolean {
  const entry = FOOD_IMAGE_MANIFEST[slug];
  if (!entry) return false;
  if (jainFriendly) return entry.dietSafe.includes("jain");
  if (vegType === "veg") return entry.dietSafe.includes("veg");
  if (vegType === "egg" || vegType === "eggetarian") {
    return entry.dietSafe.includes("egg") || entry.dietSafe.includes("veg");
  }
  return true;
}

/**
 * Centralized safety-first food photography resolver:
 * 1. Exact normalized dish match
 * 2. Dish-family keyword match
 * 3. Compatible cuisine & diet category image
 * 4. Neutral diet-safe culinary photograph
 *
 * Strictly enforces dietary & allergen visual rules (no meat/egg imagery on veg/jain,
 * no peanut-chikki imagery when peanuts are avoided/absent, no potato imagery on Jain).
 */
export function resolveFoodImage(input: FoodImageInput): ResolvedFoodImage {
  const rawName = input.dishName ?? "";
  const norm = normalizeDishTitle(rawName);
  const cat = (input.category ?? "").toLowerCase();
  const cuisine = input.cuisine ?? "";
  const isStrictVeg = input.vegType === "veg";
  const isJain = input.jainFriendly === true;
  const isStrictVegOrJain = isStrictVeg || isJain;
  const avoidsPeanut = input.avoidAllergens?.some((a) => a.toLowerCase() === "peanut") ?? false;

  let slug = "veg-thali";
  let tier: FoodImageResolutionTier = "neutral";

  if (norm && EXACT_NORMALIZED_SLUGS[norm]) {
    slug = EXACT_NORMALIZED_SLUGS[norm];
    tier = "exact";
  } else if (norm) {
    tier = "family";
    if (norm.includes("mysore") && norm.includes("dosa")) slug = "mysore-masala-dosa";
    else if (norm.includes("dosa")) slug = "south-indian-dosa";
    else if (norm.includes("idli")) slug = "idli-sambar";
    else if (norm.includes("vada sambar") || norm.includes("medu vada")) slug = "medu-vada";
    else if (norm.includes("upma")) slug = "rava-upma";
    else if (norm.includes("uttapam")) slug = "uttapam";
    else if (norm.includes("pongal")) slug = "pongal";
    else if (norm.includes("lemon rice")) slug = "lemon-rice";
    else if (norm.includes("jeera rice") || norm.includes("pulao")) slug = "jeera-rice";
    else if (norm.includes("biryani")) {
      if (isStrictVegOrJain) slug = "biryani";
      else if (input.vegType === "egg" || norm.includes("egg")) slug = "egg-biryani";
      else if (norm.includes("mutton")) slug = "mutton-biryani";
      else slug = "hyderabadi-chicken-biryani";
    } else if (norm.includes("noodles") || norm.includes("hakka")) slug = "chinese-noodles";
    else if (norm.includes("fried rice")) {
      slug = !isStrictVegOrJain && (input.vegType === "egg" || norm.includes("egg")) ? "egg-fried-rice" : "fried-rice";
    } else if (norm.includes("manchurian")) slug = "manchurian";
    else if (norm.includes("butter masala")) slug = "paneer-butter-masala";
    else if (norm.includes("kadai paneer")) slug = "kadai-paneer";
    else if (norm.includes("palak paneer")) slug = "palak-paneer";
    else if (norm.includes("paneer tikka")) slug = "paneer-tikka";
    else if (norm.includes("paneer")) slug = "paneer-dish";
    else if (norm.includes("dal makhani")) slug = "dal-makhani";
    else if (norm.includes("chole bhature")) slug = "chole-bhature";
    else if (norm.includes("paratha")) slug = isJain ? "palak-paneer" : "aloo-paratha";
    else if (norm.includes("pav bhaji")) slug = "pav-bhaji";
    else if (norm.includes("vada pav")) slug = "vada-pav";
    else if (norm.includes("pani puri")) slug = "pani-puri";
    else if (norm.includes("dabeli")) slug = "dabeli";
    else if (norm.includes("bhel")) slug = "bhel-puri";
    else if (norm.includes("samosa")) slug = "samosa";
    else if (norm.includes("kathi roll") || norm.includes("roll")) slug = isStrictVegOrJain ? "paneer-tikka" : "kathi-roll";
    else if (norm.includes("khichdi")) slug = "khichdi-bowl";
    else if (norm.includes("salad") || norm.includes("quinoa") || norm.includes("sprout")) slug = "healthy-salad";
    else if (norm.includes("brownie")) slug = isStrictVegOrJain ? "desserts-gulab-jamun" : "chocolate-brownie";
    else if (norm.includes("rasmalai")) slug = "rasmalai";
    else if (norm.includes("custard") || norm.includes("fruit")) slug = "fruit-custard";
    else if (norm.includes("jalebi")) slug = "jalebi";
    else if (norm.includes("chikki")) slug = avoidsPeanut ? "rasmalai" : "peanut-chikki";
    else if (norm.includes("gulab jamun") || cat.includes("dessert")) slug = "desserts-gulab-jamun";
    else if (norm.includes("chai") || norm.includes("tea")) slug = "masala-chai";
    else if (norm.includes("coffee")) slug = "filter-coffee";
    else if (!isStrictVegOrJain && norm.includes("crab")) slug = "crab-masala";
    else if (!isStrictVegOrJain && norm.includes("prawn")) slug = "prawn-curry";
    else if (!isStrictVegOrJain && norm.includes("fish")) slug = "fish-fry";
    else if (!isStrictVegOrJain && norm.includes("chettinad")) slug = "chettinad-chicken";
    else if (!isStrictVegOrJain && norm.includes("rogan josh")) slug = "rogan-josh";
    else if (!isStrictVegOrJain && norm.includes("kung pao")) slug = "kung-pao-chicken";
    else if (!isStrictVegOrJain && norm.includes("butter chicken")) slug = "butter-chicken";
    else if (!isStrictVegOrJain && norm.includes("chicken")) slug = "chicken-65";
    else if (norm.includes("thali")) slug = "veg-thali";
    else tier = "category";
  } else {
    tier = "category";
  }

  if (tier === "category") {
    if (cuisine && CUISINE_SAFE_SLUG[cuisine]) {
      const map = CUISINE_SAFE_SLUG[cuisine];
      slug = isJain
        ? map.jain
        : isStrictVeg
          ? map.veg
          : input.vegType === "egg" || input.vegType === "eggetarian"
            ? map.egg
            : map.nonveg;
    } else {
      tier = "neutral";
      slug = "veg-thali";
    }
  }

  // Authoritative safety enforcement (diet, Jain & peanut constraints)
  if (avoidsPeanut && slug === "peanut-chikki") {
    slug = "rasmalai";
  }
  if (isJain && slug === "aloo-paratha") {
    slug = "veg-thali";
  }
  if (!isSlugDietSafe(slug, input.vegType, input.jainFriendly)) {
    slug = isJain ? "veg-thali" : isStrictVeg ? "veg-thali" : "fried-rice";
  }

  const asset = FOOD_IMAGE_MANIFEST[slug] ?? FOOD_IMAGE_MANIFEST["veg-thali"];
  const label = input.dishName || input.cuisine || "Prepared dish";

  return {
    slug: asset.slug,
    src: getFoodAssetUrl(asset.slug),
    fallbackSrc: getCuisineImageDataUri(cuisine || "Indian"),
    alt: `Representative ${cuisine ? `${cuisine} ` : ""}serving of ${label}`,
    isRepresentativeNote: "Representative dish imagery",
    tier,
    kind: asset.kind
  };
}

export interface DiscoverCategoryItem {
  id: string;
  label: string;
  subtitle: string;
  filterType: "cuisine" | "query";
  filterValue: string;
  imageSrc: string;
  dietCompatible: Array<"veg" | "jain" | "eggetarian" | "nonveg">;
}

export const DISCOVER_CATEGORIES: DiscoverCategoryItem[] = [
  { id: "biryani", label: "Biryani", subtitle: "Fragrant handi picks", filterType: "cuisine", filterValue: "Biryani", imageSrc: getFoodAssetUrl("biryani"), dietCompatible: ["veg", "jain", "eggetarian", "nonveg"] },
  { id: "south-indian", label: "South Indian", subtitle: "Dosa, idli & vada", filterType: "cuisine", filterValue: "South Indian", imageSrc: getFoodAssetUrl("south-indian-dosa"), dietCompatible: ["veg", "jain", "eggetarian", "nonveg"] },
  { id: "north-indian", label: "North Indian", subtitle: "Curries & breads", filterType: "cuisine", filterValue: "North Indian", imageSrc: getFoodAssetUrl("paneer-butter-masala"), dietCompatible: ["veg", "jain", "eggetarian", "nonveg"] },
  { id: "chinese", label: "Chinese", subtitle: "Wok bowls & noodles", filterType: "cuisine", filterValue: "Chinese", imageSrc: getFoodAssetUrl("chinese-noodles"), dietCompatible: ["veg", "jain", "eggetarian", "nonveg"] },
  { id: "street-food", label: "Street Food", subtitle: "Pav bhaji & chaat", filterType: "cuisine", filterValue: "Street Food", imageSrc: getFoodAssetUrl("pav-bhaji"), dietCompatible: ["veg", "jain", "eggetarian", "nonveg"] },
  { id: "healthy", label: "Healthy Bowls", subtitle: "Salads & khichdi", filterType: "cuisine", filterValue: "Healthy", imageSrc: getFoodAssetUrl("healthy-salad"), dietCompatible: ["veg", "jain", "eggetarian", "nonveg"] },
  { id: "desserts", label: "Desserts", subtitle: "Sweets & rasmalai", filterType: "cuisine", filterValue: "Desserts", imageSrc: getFoodAssetUrl("desserts-gulab-jamun"), dietCompatible: ["veg", "jain", "eggetarian", "nonveg"] },
  { id: "seafood", label: "Coastal Seafood", subtitle: "Curries & grills", filterType: "cuisine", filterValue: "Seafood", imageSrc: getFoodAssetUrl("prawn-curry"), dietCompatible: ["nonveg"] },
  { id: "paneer", label: "Paneer Specials", subtitle: "Rich vegetarian curries", filterType: "query", filterValue: "Paneer", imageSrc: getFoodAssetUrl("paneer-dish"), dietCompatible: ["veg", "jain", "eggetarian", "nonveg"] },
  { id: "breakfast", label: "Tiffin & Upma", subtitle: "Idli, vada & upma", filterType: "query", filterValue: "Idli", imageSrc: getFoodAssetUrl("idli-sambar"), dietCompatible: ["veg", "jain", "eggetarian", "nonveg"] }
];

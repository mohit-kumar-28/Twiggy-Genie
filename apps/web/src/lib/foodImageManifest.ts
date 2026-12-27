export interface FoodAssetEntry {
  slug: string;
  file: string;
  kind: "photo" | "illustration";
  source: "Nano Banana" | "Wikimedia Commons" | "Local SVG";
  license: string;
  dietSafe: Array<"veg" | "jain" | "egg" | "nonveg">;
}

export const FOOD_IMAGE_MANIFEST: Record<string, FoodAssetEntry> = {
  "hero-feast": { slug: "hero-feast", file: "hero-feast.jpg", kind: "photo", source: "Nano Banana", license: "Project original", dietSafe: ["veg", "nonveg", "egg"] },
  "south-indian-dosa": { slug: "south-indian-dosa", file: "south-indian-dosa.jpg", kind: "photo", source: "Nano Banana", license: "Project original", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "paneer-dish": { slug: "paneer-dish", file: "paneer-dish.jpg", kind: "photo", source: "Nano Banana", license: "Project original", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "dal-makhani": { slug: "dal-makhani", file: "dal-makhani.jpg", kind: "photo", source: "Nano Banana", license: "Project original", dietSafe: ["veg", "egg", "nonveg"] },
  "chinese-noodles": { slug: "chinese-noodles", file: "chinese-noodles.jpg", kind: "photo", source: "Nano Banana", license: "Project original", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "fried-rice": { slug: "fried-rice", file: "fried-rice.jpg", kind: "photo", source: "Nano Banana", license: "Project original", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "manchurian": { slug: "manchurian", file: "manchurian.jpg", kind: "photo", source: "Nano Banana", license: "Project original", dietSafe: ["veg", "egg", "nonveg"] },
  "healthy-salad": { slug: "healthy-salad", file: "healthy-salad.jpg", kind: "photo", source: "Nano Banana", license: "Project original", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "seafood-curry": { slug: "seafood-curry", file: "seafood-curry.jpg", kind: "photo", source: "Nano Banana", license: "Project original", dietSafe: ["nonveg"] },
  "desserts-gulab-jamun": { slug: "desserts-gulab-jamun", file: "desserts-gulab-jamun.jpg", kind: "photo", source: "Nano Banana", license: "Project original", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "khichdi-bowl": { slug: "khichdi-bowl", file: "khichdi-bowl.jpg", kind: "photo", source: "Nano Banana", license: "Project original", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "biryani": { slug: "biryani", file: "biryani.jpg", kind: "photo", source: "Nano Banana", license: "Project original", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "idli-sambar": { slug: "idli-sambar", file: "idli-sambar.jpg", kind: "photo", source: "Nano Banana", license: "Project original", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "medu-vada": { slug: "medu-vada", file: "medu-vada.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "rava-upma": { slug: "rava-upma", file: "rava-upma.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "mysore-masala-dosa": { slug: "mysore-masala-dosa", file: "mysore-masala-dosa.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "egg", "nonveg"] },
  "uttapam": { slug: "uttapam", file: "uttapam.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 2.0", dietSafe: ["veg", "egg", "nonveg"] },
  "pongal": { slug: "pongal", file: "pongal.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "lemon-rice": { slug: "lemon-rice", file: "lemon-rice.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 3.0", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "jeera-rice": { slug: "jeera-rice", file: "jeera-rice.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "paneer-butter-masala": { slug: "paneer-butter-masala", file: "paneer-butter-masala.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "kadai-paneer": { slug: "kadai-paneer", file: "kadai-paneer.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "egg", "nonveg"] },
  "palak-paneer": { slug: "palak-paneer", file: "palak-paneer.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "paneer-tikka": { slug: "paneer-tikka", file: "paneer-tikka.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 2.0", dietSafe: ["veg", "egg", "nonveg"] },
  "chole-bhature": { slug: "chole-bhature", file: "chole-bhature.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "egg", "nonveg"] },
  "aloo-paratha": { slug: "aloo-paratha", file: "aloo-paratha.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "egg", "nonveg"] },
  "veg-thali": { slug: "veg-thali", file: "veg-thali.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "butter-chicken": { slug: "butter-chicken", file: "butter-chicken.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["nonveg"] },
  "rogan-josh": { slug: "rogan-josh", file: "rogan-josh.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY 3.0", dietSafe: ["nonveg"] },
  "chettinad-chicken": { slug: "chettinad-chicken", file: "chettinad-chicken.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["nonveg"] },
  "chicken-65": { slug: "chicken-65", file: "chicken-65.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 2.0", dietSafe: ["nonveg"] },
  "hyderabadi-chicken-biryani": { slug: "hyderabadi-chicken-biryani", file: "hyderabadi-chicken-biryani.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY 2.0", dietSafe: ["nonveg"] },
  "mutton-biryani": { slug: "mutton-biryani", file: "mutton-biryani.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 3.0", dietSafe: ["nonveg"] },
  "egg-biryani": { slug: "egg-biryani", file: "egg-biryani.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 3.0", dietSafe: ["egg", "nonveg"] },
  "egg-fried-rice": { slug: "egg-fried-rice", file: "egg-fried-rice.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["egg", "nonveg"] },
  "kung-pao-chicken": { slug: "kung-pao-chicken", file: "kung-pao-chicken.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 3.0", dietSafe: ["nonveg"] },
  "pav-bhaji": { slug: "pav-bhaji", file: "pav-bhaji.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "egg", "nonveg"] },
  "pani-puri": { slug: "pani-puri", file: "pani-puri.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "vada-pav": { slug: "vada-pav", file: "vada-pav.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "egg", "nonveg"] },
  "dabeli": { slug: "dabeli", file: "dabeli.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "egg", "nonveg"] },
  "bhel-puri": { slug: "bhel-puri", file: "bhel-puri.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY 2.0", dietSafe: ["veg", "egg", "nonveg"] },
  "kathi-roll": { slug: "kathi-roll", file: "kathi-roll.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["nonveg"] },
  "rasmalai": { slug: "rasmalai", file: "rasmalai.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "chocolate-brownie": { slug: "chocolate-brownie", file: "chocolate-brownie.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 3.0", dietSafe: ["egg", "nonveg"] },
  "fruit-custard": { slug: "fruit-custard", file: "fruit-custard.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 3.0", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "peanut-chikki": { slug: "peanut-chikki", file: "peanut-chikki.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "fish-fry": { slug: "fish-fry", file: "fish-fry.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["nonveg"] },
  "prawn-curry": { slug: "prawn-curry", file: "prawn-curry.webp", kind: "photo", source: "Wikimedia Commons", license: "Public domain", dietSafe: ["nonveg"] },
  "crab-masala": { slug: "crab-masala", file: "crab-masala.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["nonveg"] },
  "masala-chai": { slug: "masala-chai", file: "masala-chai.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "filter-coffee": { slug: "filter-coffee", file: "filter-coffee.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", dietSafe: ["veg", "jain", "egg", "nonveg"] },
  "samosa": { slug: "samosa", file: "samosa.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 2.0", dietSafe: ["veg", "egg", "nonveg"] },
  "jalebi": { slug: "jalebi", file: "jalebi.webp", kind: "photo", source: "Wikimedia Commons", license: "CC BY-SA 2.0", dietSafe: ["veg", "jain", "egg", "nonveg"] }
};

export function getFoodAssetUrl(slug: string): string {
  const entry = FOOD_IMAGE_MANIFEST[slug];
  return entry ? `/images/food/${entry.file}` : "/images/food/veg-thali.webp";
}

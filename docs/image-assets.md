# Food Imagery Strategy, Assets & Provenance

The official `twiggy_genie_v1` dataset contains restaurant and dish metadata without photographs. All Phase 15 visual assets are self-hosted locally inside `apps/web/public/images/food/` and resolved via [`foodImageResolver.ts`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/lib/foodImageResolver.ts).

## Asset Inventory & Provenance (**23 Total Local Visuals**)

### 1. Original AI-Generated Studio Food Photographs (**11 `.jpg` files via Nano Banana**)
1. `hero-feast.jpg` — Overhead Indian culinary spread (landing hero)
2. `south-indian-dosa.jpg` — Crispy masala dosa with coconut chutney & sambar
3. `paneer-dish.jpg` — Kadai paneer with peppers and coriander
4. `dal-makhani.jpg` — Black lentil dal makhani with blistered naan
5. `chinese-noodles.jpg` — Wok-tossed vegetable hakka noodles
6. `fried-rice.jpg` — Schezwan vegetable fried rice
7. `manchurian.jpg` — Glazed vegetable manchurian
8. `healthy-salad.jpg` — Colorful quinoa & roasted vegetable grain bowl
9. `seafood-curry.jpg` — Coastal prawn & fish coconut curry (restricted strictly to `nonveg` items)
10. `desserts-gulab-jamun.jpg` — Syrup-soaked gulab jamun & saffron rasmalai
11. `khichdi-bowl.jpg` — Golden millet comfort khichdi bowl

### 2. Original Curated Editorial Vector Illustrations (**12 `.svg` files**)
Created locally for categories where image-generation API capacity (`HTTP 503`) was unavailable during batching:
`biryani.svg`, `idli-vada.svg`, `breakfast-upma.svg`, `north-indian-curry.svg`, `chole-bhature.svg`, `aloo-paratha.svg`, `veg-thali.svg`, `butter-chicken.svg`, `street-food-chaat.svg`, `vada-pav-bhaji.svg`, `kathi-roll.svg`, `brownie-dessert.svg`.

Plus inline SVG fallback via [`cuisineVisuals.ts`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/lib/cuisineVisuals.ts).

## Dietary Truthfulness & Attribution Rules
- `butter-chicken.svg`, `seafood-curry.jpg`, and `kathi-roll.svg` are never mapped to `veg`, `egg`, or `jainFriendly` items.
- `aloo-paratha.svg` (root potato) is blocked for `jainFriendly: true` dishes (`veg-thali.svg` used instead).
- Images carry `Representative serving illustration` alt/captions so users never mistake category visuals for verified photos of a specific restaurant kitchen.
- No third-party stock hotlinks, unverified external URLs, or branded restaurant logos are used.


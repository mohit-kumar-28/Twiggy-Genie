# Phase 15B Visual & Functional Root-Cause Audit

This audit inspects the captured Phase 15 screenshots (`C:\Users\BIT\.gemini\antigravity\brain\a49d37f8-2f4d-4721-9db4-060724185505\phase15-screenshots\`), traces the live SSE/hydration/UI code paths in `apps/web` and `apps/server`, and analyzes image asset coverage across the `3,000`-dish catalogue (`data/extracted/twiggy_genie_v1/dishes.json`).

---

## 1. Summary of Confirmed Issues & Root Causes

| Area | Screenshot Evidence | Confirmed Root Cause(s) | Fix Scope |
| --- | --- | --- | --- |
| **Missing Genie Recommendation Cards & Red Tool Error** | `17-genie-conversation.png`, `18-genie-recommendations.png`, `19-genie-tool-traces.png` | **1) Production hydration gap**: `agentRunner.ts` (`persistConversationTurn`) only persisted `{ toolTrace }` inside `Message.metadata`, omitting verified `recommendations`; `useGenieChat.ts` (`openConversation`) also ignored `m.metadata?.recommendations`. Reloading or navigating to `/genie/:id` erased dish cards.<br>**2) Status mismatch**: `ToolActivity.tsx` only counted `status === "success"` (`"0 tool steps completed"` with red `X` when given `"completed"` or policy rejections).<br>**3) Stale suggestions**: `Agent` / `GeniePage.tsx` showed `"Add the first one"` and `"Preview order"` even on empty carts or failed/quota turns.<br>**4) Fixture mismatch**: `tests/e2e/phase15.spec.ts` used `status: "completed"` and re-used one frame for `17`/`18`. | `agentRunner.ts`, `useGenieChat.ts`, `ToolActivity.tsx`, `DishRecommendationCard.tsx`, `GenieActionCards.tsx`, `GeniePage.tsx`, Playwright fixtures |
| **Provider Error Card Aesthetics** | `40-error-state.png`, `37-dark-mode-genie.png` | `AgentErrorCard` used a stark red alert box with harsh `#dc2626` heading and an irrelevant `View Orders` action on discovery rate limits, plus stale chat chips below. | `AgentErrorCard` (calmer UI, contextual actions, optional verified Retry-After countdown) |
| **Food Photography Disparity & Orange SVG Plate Repeat** | `07-discover-desktop.png`, `13-restaurant-menu.png` | Only `11` `.jpg` photos existed across `47` base dish families (`3,000` dishes); `12` category SVGs rendered flat orange circle plates on Biryani, North Indian Curry, Street Food, Idli Sambar, Medu Vada, and Rava Upma cards alongside photorealistic Dosa/Noodles. | Expand photo library to `40–60` consistent editorial dishes (`WebP`/`JPG`), normalize names (`(Combo)`, `(Special)`), enforce strict diet/allergen safety |
| **Restaurant Menu Blank Right Column & Sticky Filter Crowd** | `13-restaurant-menu.png` | `.menu-layout-grid` set `align-items: start`, shrinking `<aside className="menu-cart-aside">` to content height so inner `.menu-cart-sticky` scrolled away above the fold, leaving the right `330px` column blank below scroll. Lacked a dedicated left section sidebar (`menu-cat-aside`). | 3-column desktop grid (sticky category rail + central menu + sticky full-height `menu-cart-aside`), compact horizontal dish cards (`128px` image, crisp hierarchy), non-obstructing sticky bar |
| **Mobile Landing Header Clipping & Truncated Input** | `02-landing-mobile.png` | On `390px` guest header, `ThemeToggle` + `Login` + `Get started` compressed `.brand-link`, clipping `"Twiggy Geni"`. Hero food photo appeared far below CTA/draft/sample stack; `"Try: “Something spicy, veget"` truncated against inline button. | Compact mobile guest header (`[Logo] Twiggy Genie` + `Login` + `Get started` + mobile sheet menu for Theme), higher hero visual placement, responsive placeholders & stacked prompt button on small screens |
| **Mobile Discovery Vertical Bloat** | `08-discover-mobile.png` | Full city select + full address select + weather + diet summary + Search + Filters + Genie banner pushed categories almost completely below `844px`. | Compact consolidated `LocationSelector` pill/sheet, concise hero, single horizontal filter strip + `Filters` drawer so food categories & dishes appear early |
| **Cart Technical Jargon & Missing Dish Thumbnails** | `23-cart-desktop.png` | Rendered `"Version 2 · Bengaluru"`, `"Payable Total"`, `"Prep 10m"`, unformatted budget/strings, and lacked dish thumbnails in `CartItemRow.tsx`. | Customer-friendly labels (`"Delivering to..."`, `"Total to pay"`, `"10 min preparation"`, `"Vegetarian"`, `"Avoiding peanuts"`), `Intl.NumberFormat("en-IN")`, dish thumbnails |
| **Basic Tracking Bar & Timing Ambiguity** | `28-order-tracking.png` | `DeliveryVisual.tsx` used a 2-circle line with a `"TG"` pill; header showed `02:30` next to `Simulated (demo) · Checkout ETA 18m` without clear distinction. | Custom theme-aware SVG neighborhood scene (storefront, steam/cooking, curved route, trees, scooter, destination home) with CSS/reduced-motion animation + clear copy |

---

## 2. Baseline Asset Coverage Audit (`data/extracted/twiggy_genie_v1/dishes.json`)

- **Catalogue size**: `3,000` dishes across `120` restaurants and `6` cities (`47` distinct base dish names after stripping size/variant suffixes).
- **Existing assets prior to Phase 15B (`23` total)**:
  - **Distinct JPG photographs (`11`)**: `hero-feast.jpg`, `south-indian-dosa.jpg`, `paneer-dish.jpg`, `dal-makhani.jpg`, `chinese-noodles.jpg`, `fried-rice.jpg`, `manchurian.jpg`, `healthy-salad.jpg`, `seafood-curry.jpg`, `desserts-gulab-jamun.jpg`, `khichdi-bowl.jpg`.
  - **Custom SVG illustrations (`12`)**: `aloo-paratha.svg`, `biryani.svg`, `breakfast-upma.svg`, `brownie-dessert.svg`, `butter-chicken.svg`, `chole-bhature.svg`, `idli-vada.svg`, `kathi-roll.svg`, `north-indian-curry.svg`, `street-food-chaat.svg`, `vada-pav-bhaji.svg`, `veg-thali.svg`.
- **High-frequency dataset gaps highlighted in UI**:
  - `Biryani` (`Veg Dum Biryani`, `Hyderabadi Chicken Biryani`, `Egg Biryani`, `Paneer Biryani`, `Mutton Biryani` — `350` dishes) -> previously SVG circle plate.
  - `Breakfast / Tiffin` (`Idli Sambar`, `Medu Vada`, `Rava Upma` — `192` dishes) -> previously SVG circle plates; Idli Sambar and Medu Vada shared one SVG.
  - `Street Food` (`Pav Bhaji`, `Bhel Puri`, `Pani Puri`, `Vada Pav`, `Dabeli`, `Sprouts Chaat` — `387` dishes) -> previously SVG circle plates.
  - `North Indian Curries & Breads` (`Paneer Butter Masala`, `Kadai Paneer`, `Chole Bhature`, `Aloo Paratha`, `Butter Chicken`, `Rogan Josh` — `276` dishes) -> `north-indian-curry.svg` / `butter-chicken.svg` / `chole-bhature.svg` / `aloo-paratha.svg` SVGs.
  - `Individual Seafood, Rice & Desserts` (`Fish Fry`, `Prawn Curry`, `Crab Masala`, `Lemon Rice`, `Jeera Rice`, `Rasmalai`, `Fruit Custard`, `Peanut Chikki`, `Chocolate Brownie`) -> many shared generic photos or SVGs.

---

## 3. Verified Implementation Plan (15B.1 – 15B.10)

1. **15B.1**: Extend shared Zod/TS types (`GenieDisplayedDish`, `GenieToolTraceItem` with distinct states), persist & hydrate verified recommendations inside `Message.metadata`, prevent Assistant text from claiming recommendations without verified cards, upgrade `DishRecommendationCard` layout (`96–112px` desktop thumbnail, inline qty controls when already in cart).
2. **15B.2**: Fix `ToolActivity` truthful state/labels (`running` / `success` / `rejected` / `error` / `cancelled` / `timed_out`), derive contextual suggestion chips safely from live frontend + backend state, and design calmer `AgentErrorCard` with verified retry-after support.
3. **15B.3**: Expand local food photo library using authorized Nano Banana editorial studio generation (`apps/web/public/images/food/`), add `foodImageManifest.ts` + strict normalization/diet-safety rules in `foodImageResolver.ts`, and implement `npm run verify:images`.
4. **15B.4–15B.7**: Fix sticky 3-column desktop menu layout + horizontal dish cards + sticky filter spacing, clean mobile guest header + above-the-fold hero photo + non-truncated search inputs, consolidate mobile discovery location selector + category chips, and polish customer-facing cart/checkout language & Indian rupee formatting.
5. **15B.8–15B.10**: Replace `DeliveryVisual.tsx` with a themed illustrated delivery route animated strictly by backend order state (`PLACED`, `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`, `CANCELLED`) with `prefers-reduced-motion`, audit dark mode & customer copy, expand Playwright E2E + responsive + axe-core + image coverage verification (`phase15b-screenshots/`), optimize route-level bundle splitting, and verify all workspace regressions.

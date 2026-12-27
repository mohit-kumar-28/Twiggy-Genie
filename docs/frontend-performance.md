# Frontend Performance & Asset Optimization

## 1. Optimization Measures

- **Self-Hosted Typography**: `@fontsource/plus-jakarta-sans` and `@fontsource/inter` are imported directly in `apps/web/src/main.tsx` and bundled as `.woff2` subsets without render-blocking external font CDN requests.
- **Zero-Flash Theme Initialization**: `apps/web/index.html` applies `localStorage("twiggy_theme")` or `prefers-color-scheme` before React mounts, eliminating theme flicker on initial paint.
- **Vendor Chunking**: `apps/web/vite.config.ts` splits vendor dependencies using Rollup `manualChunks` (`vendor-react`, `vendor-markdown`, `vendor-icons`).
- **Curated Local Food Media (`Phase 15K`)**: `apps/web/src/lib/foodImageResolver.ts` maps categories and dishes cleanly onto `23` local optimized assets in `apps/web/public/images/food/` (`11` `.jpg` photographs + `12` lightweight vector `.svg` illustrations) with zero external stock hotlinks and consistent aspect-ratio framing via `<FoodImage />` (`loading="lazy"`, `decoding="async"`).

## 2. Production Bundle Metrics (`npm run build`)

Verified Vite build (`2511` modules transformed, built in `11.43s`):

| Asset | Raw Size | Gzip Size |
| --- | --- | --- |
| `dist/index.html` | `1.42 kB` | `0.66 kB` |
| `dist/assets/index-*.css` | `100.54 kB` | `30.89 kB` |
| `dist/assets/vendor-icons-*.js` | `19.86 kB` | `7.12 kB` |
| `dist/assets/vendor-react-*.js` | `52.76 kB` | `18.58 kB` |
| `dist/assets/vendor-markdown-*.js` | `121.52 kB` | `37.47 kB` |
| `dist/assets/index-*.js` | `526.34 kB` | `143.56 kB` |

Note: Bundle hygiene scan confirmed zero hardcoded `localhost:4000` API origins or secret/credential prefixes inside `apps/web/dist/assets/*.js`.

## 3. Navigation Timing Benchmarks (Local Dev Verification)

Measured via Playwright `PerformanceNavigationTiming` in `tests/e2e/phase15-a11y.spec.ts` (`reports/phase15-a11y-perf.json`, `2026-12-27T15:35:16.450Z`):

| Route | `domInteractiveMs` | `loadEventMs` |
| --- | --- | --- |
| `/` | `81 ms` | `793 ms` |
| `/login` | `83 ms` | `323 ms` |
| `/register` | `40 ms` | `267 ms` |
| `/discover` | `63 ms` | `268 ms` |
| `/genie` | `51 ms` | `339 ms` |
| `/cart` | `67 ms` | `296 ms` |
| `/profile` | `37 ms` | `260 ms` |

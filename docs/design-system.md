# Twiggy Genie Design System (Phase 15A)

## 1. Brand Identity
- **Product Name**: Twiggy Genie
- **Logo Mark** ([`TwiggyLogo.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/brand/TwiggyLogo.tsx), [`favicon.svg`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/public/favicon.svg)): Original geometric serving cloche and plate silhouette combined with a four-point assistant sparkle in `#F96522`.

## 2. Color Tokens ([`tokens.css`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/styles/tokens.css))

### Light Theme (`data-theme="light"`)
- **Primary Orange**: `#F96522` (`--color-primary`), Hover `#DE4B0D`, Active `#C23E08`, Accent Text `#C2410C` (WCAG AA contrast compliant on white/soft tint), Soft `#FFF1E8`, Subtle `#FFF8F3`
- **Surfaces**: Background `#FFFFFF`, Secondary `#F8F9FB`, Warm Hero `#FFFAF6`, Elevated `#FFFFFF`
- **Text**: Primary `#18181B`, Secondary `#52525B`, Muted `#71717A`
- **Borders & Status**: Border `#E4E4E7`, Success `#15803D` (`#F0FDF4`), Warning `#B45309` (`#FFFBEB`), Error `#DC2626` (`#FEF2F2`), Info `#2563EB` (`#EFF6FF`)

### Dark Theme (`data-theme="dark"`)
- **Surfaces**: Background `#111113`, Secondary `#16161A`, Surface `#1B1B1F`, Elevated `#242429`, Subtle `#2A2A31`
- **Borders & Text**: Border `#34343B`, Primary Text `#FAFAFA`, Secondary `#D4D4D8`, Muted `#A1A1AA`
- **Accent**: `#FF824D` (`--color-accent-text`), Primary button `#F96522`
- **Theme Persistence & Zero-Flash Boot**: Inline boot script in [`index.html`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/index.html) resolves `localStorage.getItem("twiggy_theme")` (`light` | `dark` | `system`) before React mounts, managed at runtime via [`ThemeContext.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/context/ThemeContext.tsx).

## 3. Typography & Spacing Scale
- **Self-Hosted Fonts**: `@fontsource/plus-jakarta-sans` (headings `500/600/700/800`) and `@fontsource/inter` (body `400/500/600`), paired with `"Noto Sans Devanagari", "Nirmala UI"` system fallback for Hindi/Hinglish.
- **Scale & Geometry**: Spacing built on `4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80px`; radii `--radius-sm: 8px`, `--radius-md: 12px`, `--radius-btn: 12px`, `--radius-card: 18px`, `--radius-lg: 24px`, `--radius-pill: 999px`; `prefers-reduced-motion: reduce` honors zero motion automatically.


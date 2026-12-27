# Accessibility Architecture & Verification (WCAG 2.2 AA)

Twiggy Genie enforces WCAG 2.2 Level AA accessibility across light and dark color schemes, desktop and mobile viewports, and keyboard/screen-reader workflows.

## 1. Key Accessibility Controls Implemented

- **Skip Navigation & Landmarks**: `Layout.tsx` renders an accessible `.skip-link` targeting `#main-content`, semantic `<header>`, `<nav>` (`aria-label="Main navigation"`, `aria-label="Guest navigation"`, `aria-label="Mobile quick navigation"`), and `<main id="main-content">`.
- **Keyboard Focus & Escape Handling**:
  - `:focus-visible` outlines use `2px solid var(--color-focus)` with `2px` offset across all buttons, inputs, links, and interactive cards.
  - `Overlay.tsx` (`Modal`, `Drawer`, `Dropdown`) and `CartDrawer.tsx` bind `Escape` key dismissal, backdrop-click close, `role="dialog"` / `aria-modal="true"`, and focus restoration when closed.
  - `ChatComposer.tsx` respects IME composition (`nativeEvent.isComposing`), `Enter` to send, and `Shift+Enter` for multiline composition.
- **Reduced Motion**: `apps/web/src/styles/tokens.css` resets `--duration-fast`, `--duration-std`, and `--duration-drawer` to `0ms` and disables smooth-scroll / CSS animations under `@media (prefers-reduced-motion: reduce)`.
- **Non-Color Indicators**:
  - Inline prose links (`p a:not(.tg-btn):not(.btn), .auth-form-footer a`) carry explicit underlines (`text-decoration: underline; text-underline-offset: 3px`) to satisfy WCAG 1.4.1 (`link-in-text-block`).
  - Dietary status (`veg`, `nonveg`, `egg`), Jain compatibility, spice levels (`SpiceIndicator`), allergen warnings, and order states always pair color with text labels and/or icons (`CommerceBadges.tsx`).

## 2. Contrast Fixes Verified During Phase 15 Audit

1. **Primary Brand Accent**: Adjusted `--color-primary` from `#F96522` (`3.03:1` with `#FFFFFF`) to `#D24106` (`#B83703` hover, `#9E2E02` active, `--color-accent-text: #B83703` in light / `#FF824D` in dark) so solid buttons and accent text meet `>= 4.5:1`.
2. **Step Number Badges**: Updated `.step-num` text color to `var(--color-text-muted)`.
3. **Destructive & Error Actions**: Adjusted light `--color-error` from `#DC2626` (`4.41:1` on `#FEF2F2`) to `#B91C1C`, dark `--color-error` to `#FCA5A5`, and `.btn-danger:hover` to solid `#B91C1C` with `#FFFFFF` text.
4. **Inline Link Distinguishing**: Added explicit underline styling for inline links inside text paragraphs and `.auth-form-footer`.

## 3. Automated Verification Results (`@axe-core/playwright`)

Command: `npm run verify:accessibility -- --project=desktop --reporter=list`  
Tags tested: `wcag2a`, `wcag2aa`, `wcag21aa`, `wcag22aa`  
Measured timestamp: `2026-12-27T15:35:16.450Z` (see `reports/phase15-a11y-perf.json`)

| Route | Theme | Serious/Critical Violations |
| --- | --- | --- |
| `/` | Light | 0 |
| `/login` | Light | 0 |
| `/register` | Light | 0 |
| `/discover` | Light | 0 |
| `/genie` | Light | 0 |
| `/cart` | Light | 0 |
| `/profile` | Light | 0 |
| `/discover` | Dark | 0 |
| `/genie` | Dark | 0 |

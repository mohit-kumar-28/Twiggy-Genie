# Phase 15 UI/UX Visual & Technical Audit

**Audit Date**: 2026-12-27  
**Baseline Viewport Inspection**: Desktop `1440x900` (`navH: 147.95px`, `scrollW: 1440px`) and Mobile `390x844`  
**Baseline Screenshots**: `phase15-baseline/before-01-landing-desktop.png` through `before-06-cart-desktop.png`

## Confirmed Visual, UX & Structural Issues

1. **Crowded Multi-Row Navigation (`Layout.tsx`)**
   - Authenticated header renders 11+ peer links (`Ask Genie`, `Discover`, `Groups`, `Preferences`, `Search`, `Orders`, `Profile`, `Addresses`, `MCP Tokens`, `Cart (0)`, `Logout`) plus an internal developer badge (`API Online`), inflating desktop header height to **`148px`** on two lines and wrapping heavily on mobile.
   - Secondary account routes (`Profile`, `Addresses`, `Preferences`, `Groups`, `MCP Tokens`, `Logout`) belong in an accessible user/profile dropdown menu, paired with a compact single-row desktop bar + fixed mobile bottom bar (`Home`, `Search`, `Genie`, `Orders`, `Cart`).

2. **Stale & Sparse Welcome Landing Page (`WelcomePage.tsx`)**
   - Copy still reads *"Ordering and chat tools arrive in upcoming phases."* despite Phases 1–14C being complete.
   - Lacks food photography, category discovery strip, interactive AI demo prompt, 3-step explanation, and structured footer.

3. **Ununified Design Tokens, Missing Dark Mode & Inconsistent Controls (`styles.css`)**
   - Light-only theme (`#ff6b35` accent on `#fff9f5`), scattered hex values, generic `Inter` fallback only, no semantic elevation/surface/focus tokens, no light/dark toggle or FOUC-prevention script, and no centralized UI primitive library (`apps/web/src/components/ui/`).

4. **Missing Real Food Imagery (`cuisineVisuals.ts`)**
   - Cuisine placeholders use plain colored circles (`getCuisineImageDataUri`); Dish cards in Discover, Menu, Search, and Genie recommendations lack representative food photography and clean metadata hierarchy.
   - Notice in `before-04-discover-desktop.png`: recommendation strips clip horizontally-scrolled cards mid-title (`Masala Dosa (Large)`), and dietary/spice/rating badges are absent from compact cards.

5. **Genie Workspace Ergonomics (`GeniePage.tsx`, `ChatComposer.tsx`, `GenieCartPanel.tsx`)**
   - `148px` header leaves tight vertical budget for chat scrolling; sidebar footer duplicates global nav links; the chat composer text area narrows to a cropped strip (`"Ask Genie to find food, edit your cart or track an"`).
   - No dish details modal, no visual theme settings, no responsive bottom bar on `< 768px`, and basic loading/error states across account and commerce pages.

6. **Auth, Onboarding, Checkout, Tracking, Groups & Settings Inconsistency**
   - `LoginPage` and `RegisterPage` are plain narrow boxes without visual storytelling or multi-step dietary/allergen/city onboarding.
   - Cart, Checkout, Order Tracking, Groups, Profile, Addresses, Preferences, and MCP Tokens pages share utilitarian card layouts lacking consistent spacing, visual hierarchy, skeleton loaders, and WCAG AA contrast checks.


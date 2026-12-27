# Twiggy Genie Responsive Design Architecture

## Navigation Adaptation
- **Desktop (`> 820px`)**: Single-row `68px` top header ([`Layout.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/Layout.tsx)) featuring `TwiggyBrand`, compact city badge, 3–4 center routes (`Discover`, `Ask Genie`, `Search`, `Groups` >= `1060px`), `Orders`, `Cart (N)`, compact `ThemeToggle`, and accessible Account dropdown (`My Profile`, `Addresses`, `Preferences & Favorites`, `Group Orders`, `MCP Tokens`, theme selector, `Logout`).
- **Mobile (`<= 820px`)**: Hamburger account drawer + fixed bottom bar (`Home`, `Search`, distinctive centered `Genie` orb, `Orders`, `Cart`) on standard pages with bottom safe-area padding (`calc(var(--mobile-nav-height) + env(safe-area-inset-bottom) + 28px)`). On `/genie`, the mobile bottom nav hides so the sticky chat composer retains full safe-area accessibility.

## Layout Breakpoints (`styles.css`)
- **3-Column Genie Workspace** (`270px | 1fr | 330px`) collapses smoothly at `1120px` (cart panel moves to mobile header trigger / CartDrawer) and `820px` (sidebar moves to accessible slide drawer).
- **2-Column Checkout / Cart / Groups / Split Auth** collapses cleanly to single column below `860px`.
- **3-Column Restaurant & Recommendation Grids** step smoothly down `3 cols -> 2 cols (<= 1024px) -> 1 col (<= 640px)` with `minmax(0, 1fr)` preventing grid blowout or clipped horizontal strips.

## Target Viewports Verified
`1920x1080`, `1536x864`, `1440x900`, `1366x768`, `1280x720`, `1024x768`, `820x1180`, `768x1024`, `430x932`, `390x844`, `375x812`, `360x800`, and `320x568`.


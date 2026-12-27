# Twiggy Genie Reusable Frontend Components

## UI Primitive Library (`apps/web/src/components/ui/`)

| Module | Exports | Purpose |
| --- | --- | --- |
| [`Button.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/ui/Button.tsx) | `Button`, `IconButton` | Variants (`primary`, `secondary`, `ghost`, `danger`), loading spinner, full-width & accessible icon actions |
| [`FormControls.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/ui/FormControls.tsx) | `FieldShell`, `Input`, `PasswordInput`, `SearchInput`, `Textarea`, `Select`, `Checkbox`, `RadioGroup`, `Toggle` | Accessible labels, error `role="alert"` regions, show/hide password eye toggle, clearable search |
| [`Feedback.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/ui/Feedback.tsx) | `Badge`, `Chip`, `Avatar`, `Card`, `Alert`, `Spinner`, `Skeleton`, `EmptyState`, `ErrorState`, `SectionHeading`, `ToastProvider`, `useToast` | Consistent status indicators, shimmer skeletons, empty/retry states & live notifications |
| [`Overlay.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/ui/Overlay.tsx) | `Modal`, `Drawer`, `Dropdown`, `Tooltip`, `ConfirmDialog`, `Tabs` | Focus-aware modals/drawers with `Escape` key, outside-click & background scroll lock |
| [`CommerceBadges.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/ui/CommerceBadges.tsx) | `QuantitySelector`, `PriceDisplay`, `RatingBadge`, `DietBadge`, `AllergenBadge`, `SpiceIndicator`, `ThemeToggle`, `FoodImage` | Domain badges, `₹` INR formatting, safe imagery with fallback, and 3-way theme toggle |

## Domain & Genie Components
- [`DishCard.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/DishCard.tsx) & [`DishDetailsModal.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/DishDetailsModal.tsx): Displays dish imagery, verified diet/Jain badges, tagged allergens, spice levels, and swaps `Add` cleanly to live `QuantitySelector` when already in cart.
- [`RestaurantCard.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/RestaurantCard.tsx): Card with representative food photo, open/reopening badge, optional favorite heart, rating, Haversine ETA, and starting price.
- **Genie Suite**: [`ConversationSidebar.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/genie/ConversationSidebar.tsx), [`GenieWelcome.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/genie/GenieWelcome.tsx), [`DishRecommendationCard.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/genie/DishRecommendationCard.tsx), [`ToolActivity.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/genie/ToolActivity.tsx), [`ChatComposer.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/genie/ChatComposer.tsx), [`GenieCartPanel.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/genie/GenieCartPanel.tsx), [`GenieActionCards.tsx`](file:///c:/Users/BIT/Desktop/twiggy-genie/apps/web/src/components/genie/GenieActionCards.tsx).


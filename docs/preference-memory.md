# Personalized Preference Memory (Phase 12A)

## Architecture

```mermaid
flowchart LR
  Orders["Delivered Personal Orders (isGroupOrder=false)"] --> Filter["Exclude Cancelled / Carts / Reset Cutoff"]
  Favs["FavoriteDish & FavoriteRestaurant"] --> Rank["Frequency + Recency + Favorite Scoring"]
  Filter --> Rank
  Rank --> Usual["Usual Order (>=2 occurrences)"]
  Rank --> Reorder["Safe Reorder Revalidation (Diet, Allergens, Budget, Hours, Price)"]
```

## Key Guarantees
- **Authoritative Sources**: Only `DELIVERED` personal orders (`isGroupOrder = false`) after `memoryResetAt` contribute to inferred preferences.
- **Safety First**: Reordering revalidates current diet, allergens, budget, availability, and prices into the cart—never auto-placing an order.
- **Privacy Controls**: `/preferences` provides memory opt-out (`memoryEnabled`) and `POST /api/preferences/reset-memory` (`memoryResetAt`) without deleting mandatory order history.
- **Verification**: `npm run verify:memory` (22 scenarios covered).

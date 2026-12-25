# Time & Weather Contextual Recommendations (Phase 12E)

## Contextual Ranking Architecture

```mermaid
flowchart LR
  Clock["IST Clock (Asia/Kolkata)"] --> Meal["mealContext.service (6 Meal Periods)"]
  City["City Fallback Coordinates"] --> Weather["Open-Meteo HTTPS + 900s Cache"]
  Meal --> Rank["contextualRecommendations.service"]
  Weather --> Rank
  Elig["evaluateDishEligibility (Diet, Allergens, Budget, Hours)"] --> Rank
```

## Privacy & Reliability
- **City-Only Weather Lookup**: Uses `CITY_FALLBACK_COORDINATES` only—never sends names, emails, home addresses, allergens, or tokens to Open-Meteo (`Weather data by Open-Meteo.com`).
- **Graceful Fallback**: Cache deduplication, 5s timeout, and automatic fallback to IST meal-period ranking if weather is unavailable or disabled.
- **Verification**: `npm run verify:context` (26 scenarios + live Open-Meteo HTTPS check).

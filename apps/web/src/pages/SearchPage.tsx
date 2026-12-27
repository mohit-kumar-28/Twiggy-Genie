import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Clock, SlidersHorizontal } from "lucide-react";
import { SIX_CITIES, type Allergen, type City, type Diet, type SortBy } from "@twiggy-genie/shared";
import { DishCard } from "../components/DishCard";
import { DishDetailsModal } from "../components/DishDetailsModal";
import { FilterDrawer, type DiscoveryFilterState } from "../components/FilterDrawer";
import { RestaurantCard } from "../components/RestaurantCard";
import { Chip, EmptyState, ErrorState, SearchInput, Skeleton } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import {
  ApiClientError,
  discoveryApi,
  type DishView,
  type RestaurantSummaryView
} from "../lib/api";

const RECENT_SEARCHES_KEY = "twiggy_recent_searches";
const POPULAR_TERMS = ["Paneer", "Biryani", "Dosa", "Noodles", "Khichdi", "Chaat"];

export function SearchPage() {
  const { auth } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [queryInput, setQueryInput] = useState(searchParams.get("query") ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState(searchParams.get("query") ?? "");
  const [city, setCity] = useState<City>(
    (searchParams.get("city") as City) ?? auth?.profile.city ?? "Bengaluru"
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [filters, setFilters] = useState<DiscoveryFilterState>(() => ({
    cuisine: searchParams.get("cuisine") ?? "",
    diet: (searchParams.get("diet") as Diet | "") ?? "",
    excludeAllergens: (searchParams.get("excludeAllergens")?.split(",").filter(Boolean) as Allergen[]) ?? [],
    minPrice: searchParams.get("minPrice") ?? "",
    maxPrice: searchParams.get("maxPrice") ?? "",
    minRating: searchParams.get("minRating") ?? "",
    minSpice: searchParams.get("minSpice") ?? "",
    maxSpice: searchParams.get("maxSpice") ?? "",
    maxEta: searchParams.get("maxEta") ?? "",
    maxDistanceKm: searchParams.get("maxDistanceKm") ?? "",
    openOnly: searchParams.get("openOnly") === "true",
    sortBy: (searchParams.get("sortBy") as SortBy) ?? "relevance"
  }));

  const [restaurants, setRestaurants] = useState<RestaurantSummaryView[]>([]);
  const [dishes, setDishes] = useState<
    Array<
      DishView & {
        restaurant: { id: string; name: string; cuisine: string; city: string; rating: number; isOpen: boolean; distanceKm: number };
      }
    >
  >([]);
  const [selectedDish, setSelectedDish] = useState<{
    dish: DishView;
    cuisine: string;
    restaurantName: string;
    restaurantOpen: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      const cleaned = queryInput.trim();
      setDebouncedQuery(cleaned);
      if (cleaned.length >= 2) {
        setRecentSearches((prev) => {
          const next = [cleaned, ...prev.filter((x) => x.toLowerCase() !== cleaned.toLowerCase())].slice(0, 5);
          try {
            localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [queryInput]);

  useEffect(() => {
    discoveryApi.getFilters(city).then((res) => setCuisines(res.cuisines)).catch(() => { });
  }, [city]);

  useEffect(() => {
    const nextParams = new URLSearchParams();
    if (debouncedQuery) nextParams.set("query", debouncedQuery);
    nextParams.set("city", city);
    if (filters.cuisine) nextParams.set("cuisine", filters.cuisine);
    if (filters.diet) nextParams.set("diet", filters.diet);
    if (filters.excludeAllergens.length > 0) {
      nextParams.set("excludeAllergens", filters.excludeAllergens.join(","));
    }
    if (filters.minPrice) nextParams.set("minPrice", filters.minPrice);
    if (filters.maxPrice) nextParams.set("maxPrice", filters.maxPrice);
    if (filters.minRating) nextParams.set("minRating", filters.minRating);
    if (filters.minSpice) nextParams.set("minSpice", filters.minSpice);
    if (filters.maxSpice) nextParams.set("maxSpice", filters.maxSpice);
    if (filters.maxEta) nextParams.set("maxEta", filters.maxEta);
    if (filters.openOnly) nextParams.set("openOnly", "true");
    if (filters.sortBy !== "relevance") nextParams.set("sortBy", filters.sortBy);
    setSearchParams(nextParams, { replace: true });
  }, [debouncedQuery, city, filters, setSearchParams]);

  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const commonParams = {
      query: debouncedQuery || undefined,
      city,
      cuisine: filters.cuisine || undefined,
      diet: filters.diet || undefined,
      excludeAllergens: filters.excludeAllergens,
      minPrice: filters.minPrice || undefined,
      maxPrice: filters.maxPrice || undefined,
      minRating: filters.minRating || undefined,
      minSpice: filters.minSpice || undefined,
      maxSpice: filters.maxSpice || undefined,
      maxEta: filters.maxEta || undefined,
      openOnly: filters.openOnly ? "true" : undefined,
      sortBy: filters.sortBy
    };

    Promise.all([
      discoveryApi.getRestaurants({ ...commonParams, limit: 12 }, controller.signal),
      discoveryApi.searchDishes({ ...commonParams, limit: 20 }, controller.signal)
    ])
      .then(([restRes, dishRes]) => {
        setRestaurants(restRes.restaurants);
        setDishes(dishRes.dishes);
      })
      .catch((err) => {
        if ((err as { name?: string }).name === "AbortError") return;
        setError(err instanceof ApiClientError ? err.message : "Search failed.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [debouncedQuery, city, filters, reloadKey]);

  const runSearch = () => setReloadKey((k) => k + 1);

  if (!auth) return null;

  const resetOptional = () => {
    setQueryInput("");
    setFilters({
      cuisine: "",
      diet: "",
      excludeAllergens: [],
      minPrice: "",
      maxPrice: "",
      minRating: "",
      minSpice: "",
      maxSpice: "",
      maxEta: "",
      maxDistanceKm: "",
      openOnly: false,
      sortBy: "relevance"
    });
  };

  return (
    <div style={{ display: "grid", gap: "1.5rem" }}>
      <section className="card" style={{ display: "grid", gap: "0.95rem" }}>
        <div className="section-head" style={{ marginBottom: 0 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: "clamp(1.4rem, 2.5vw, 1.8rem)" }}>Search Restaurants &amp; Dishes</h1>
            <p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.88rem" }}>
              Saved {auth.profile.diet} &amp; allergen rules remain active on every search.
            </p>
          </div>
        </div>

        <div className="search-bar-row">
          <SearchInput
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            onClear={() => setQueryInput("")}
            placeholder="Search Paneer, Biryani, South Indian..."
            aria-label="Global search"
          />
          <select
            aria-label="Search city"
            className="select"
            style={{ width: "auto" }}
            value={city}
            onChange={(e) => setCity(e.target.value as City)}
          >
            {SIX_CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-secondary" onClick={() => setDrawerOpen(true)}>
            <SlidersHorizontal size={16} />
            <span>Filters</span>
          </button>
          <button type="button" className="btn btn-secondary" onClick={resetOptional}>
            Clear Optional
          </button>
        </div>

        {/* Popular & Recent Suggestion Chips */}
        <div className="search-suggestions-row">
          <span className="muted" style={{ fontSize: "0.8rem", fontWeight: 600 }}>Popular:</span>
          {POPULAR_TERMS.map((term) => (
            <Chip
              key={term}
              active={queryInput.toLowerCase() === term.toLowerCase()}
              onClick={() => setQueryInput(term)}
            >
              {term}
            </Chip>
          ))}
          {recentSearches.length > 0 && (
            <>
              <span className="muted" style={{ fontSize: "0.8rem", fontWeight: 600, marginLeft: "0.35rem" }}>
                <Clock size={12} style={{ verticalAlign: "middle" }} /> Recent:
              </span>
              {recentSearches.map((term) => (
                <Chip key={term} onClick={() => setQueryInput(term)}>
                  {term}
                </Chip>
              ))}
            </>
          )}
        </div>

        {/* Active Filter Chips */}
        {(filters.cuisine || filters.diet || filters.maxPrice || filters.maxEta || filters.openOnly) && (
          <div className="chip-group">
            {filters.cuisine && (
              <Chip active onRemove={() => setFilters((f) => ({ ...f, cuisine: "" }))}>
                Cuisine: {filters.cuisine}
              </Chip>
            )}
            {filters.diet && (
              <Chip active onRemove={() => setFilters((f) => ({ ...f, diet: "" }))}>
                Diet: {filters.diet}
              </Chip>
            )}
            {filters.maxPrice && (
              <Chip active onRemove={() => setFilters((f) => ({ ...f, maxPrice: "" }))}>
                Max ₹{filters.maxPrice}
              </Chip>
            )}
            {filters.maxEta && (
              <Chip active onRemove={() => setFilters((f) => ({ ...f, maxEta: "" }))}>
                Under {filters.maxEta}m
              </Chip>
            )}
            {filters.openOnly && (
              <Chip active onRemove={() => setFilters((f) => ({ ...f, openOnly: false }))}>
                Open Only
              </Chip>
            )}
          </div>
        )}
      </section>

      {error && <ErrorState message={error} onRetry={runSearch} />}

      {loading ? (
        <div className="restaurant-grid">
          {[1, 2, 3].map((n) => (
            <div key={n} className="card" style={{ display: "grid", gap: "0.75rem" }}>
              <Skeleton height={150} radius="12px" />
              <Skeleton height={18} width="65%" />
            </div>
          ))}
        </div>
      ) : restaurants.length === 0 && dishes.length === 0 ? (
        <EmptyState
          title="No dishes match all your current preferences."
          description="Try increasing the delivery time limit, adjusting the spice preference, or changing the selected cuisine."
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={resetOptional}>
              Clear Optional Filters
            </button>
          }
        />
      ) : (
        <>
          <section>
            <h2 className="section-title">Matching Restaurants ({restaurants.length})</h2>
            <div className="restaurant-grid">
              {restaurants.map((r) => (
                <RestaurantCard key={r.id} restaurant={r} />
              ))}
            </div>
          </section>

          <section>
            <h2 className="section-title">Matching Dishes ({dishes.length})</h2>
            <div className="menu-dish-grid">
              {dishes.map((d) => (
                <DishCard
                  key={d.id}
                  dish={d}
                  cuisine={d.restaurant.cuisine}
                  restaurantName={`${d.restaurant.name} · ${d.restaurant.distanceKm.toFixed(1)} km`}
                  restaurantOpen={d.restaurant.isOpen}
                  onSelectDetails={(chosen) =>
                    setSelectedDish({
                      dish: chosen,
                      cuisine: d.restaurant.cuisine,
                      restaurantName: d.restaurant.name,
                      restaurantOpen: d.restaurant.isOpen
                    })
                  }
                />
              ))}
            </div>
          </section>
        </>
      )}

      <FilterDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        cuisines={cuisines}
        savedDiet={auth.profile.diet}
        savedAllergens={auth.profile.allergens}
        filters={filters}
        onApply={setFilters}
        onReset={resetOptional}
      />

      <DishDetailsModal
        dish={selectedDish?.dish ?? null}
        cuisine={selectedDish?.cuisine}
        restaurantName={selectedDish?.restaurantName}
        restaurantOpen={selectedDish?.restaurantOpen}
        onClose={() => setSelectedDish(null)}
      />
    </div>
  );
}

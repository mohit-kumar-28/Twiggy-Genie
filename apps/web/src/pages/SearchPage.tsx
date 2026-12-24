import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Clock, Flame, Plus, Search, SlidersHorizontal, Star } from "lucide-react";
import { SIX_CITIES, type Allergen, type City, type Diet, type SortBy } from "@twiggy-genie/shared";
import { FilterDrawer, type DiscoveryFilterState } from "../components/FilterDrawer";
import { RestaurantCard } from "../components/RestaurantCard";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import {
  ApiClientError,
  discoveryApi,
  type DishView,
  type RestaurantSummaryView
} from "../lib/api";

export function SearchPage() {
  const { auth } = useAuth();
  const { addItem, mutating } = useCart();
  const [searchParams, setSearchParams] = useSearchParams();

  const [queryInput, setQueryInput] = useState(searchParams.get("query") ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState(searchParams.get("query") ?? "");
  const [city, setCity] = useState<City>(
    (searchParams.get("city") as City) ?? auth?.profile.city ?? "Bengaluru"
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cuisines, setCuisines] = useState<string[]>([]);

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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(queryInput), 300);
    return () => clearTimeout(timer);
  }, [queryInput]);

  useEffect(() => {
    discoveryApi.getFilters(city).then((res) => setCuisines(res.cuisines)).catch(() => {});
  }, [city]);

  useEffect(() => {
    const nextParams = new URLSearchParams();
    if (debouncedQuery.trim()) nextParams.set("query", debouncedQuery.trim());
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

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const commonParams = {
      query: debouncedQuery.trim() || undefined,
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
  }, [debouncedQuery, city, filters]);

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
      <section className="card" style={{ display: "grid", gap: "0.9rem" }}>
        <h1 style={{ margin: 0, fontSize: "1.45rem" }}>Search Restaurants &amp; Dishes</h1>
        <div className="search-bar-row">
          <div className="search-input-wrap">
            <Search size={18} color="#6b7280" />
            <input
              className="search-input"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Search Paneer, Biryani, South Indian..."
              aria-label="Global search"
            />
          </div>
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
      </section>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="restaurant-grid">
          {[1, 2, 3].map((n) => (
            <div key={n} className="skeleton-card" aria-hidden="true" />
          ))}
        </div>
      ) : restaurants.length === 0 && dishes.length === 0 ? (
        <div className="card" style={{ textAlign: "center" }}>
          <h2 style={{ marginTop: 0 }}>No dishes match all your current preferences.</h2>
          <p className="muted">
            Try increasing the delivery time limit, adjusting the spice preference, or changing the
            selected cuisine.
          </p>
          <button type="button" className="btn btn-primary btn-sm" onClick={resetOptional}>
            Clear Optional Filters
          </button>
        </div>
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
            <div className="card-list">
              {dishes.map((d) => (
                <div
                  key={d.id}
                  className="card"
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}
                >
                  <Link
                    to={`/restaurants/${encodeURIComponent(d.restaurant.id)}`}
                    style={{ color: "inherit", textDecoration: "none", flex: "1 1 240px" }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap" }}>
                      <span className={`tag-diet ${d.vegType}`}>{d.vegType.toUpperCase()}</span>
                      {d.jainFriendly && <span className="tag-diet jain">Jain</span>}
                      <strong>{d.name}</strong>
                    </div>
                    <p className="muted" style={{ margin: "0.25rem 0" }}>
                      {d.restaurant.name} · {d.restaurant.cuisine} · {d.restaurant.distanceKm.toFixed(1)} km
                    </p>
                    <div className="restaurant-meta">
                      <span>
                        <Flame size={13} color="#ff6b35" /> {d.spiceLabel}
                      </span>
                      <span>
                        <Clock size={13} /> {d.estimatedDeliveryMinutes} min
                      </span>
                      <span>
                        <Star size={13} color="#d97706" /> {d.rating.toFixed(1)}
                      </span>
                    </div>
                  </Link>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                    <strong style={{ fontSize: "1.05rem", color: "#ff6b35" }}>₹{d.price}</strong>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={mutating || !d.isAvailable || !d.restaurant.isOpen}
                      onClick={() => void addItem({ dishId: d.id, quantity: 1 })}
                    >
                      <Plus size={14} />
                      <span>Add</span>
                    </button>
                  </div>
                </div>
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
    </div>
  );
}

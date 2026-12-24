import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ChevronRight,
  Clock,
  MapPin,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Utensils
} from "lucide-react";
import { SIX_CITIES, type City } from "@twiggy-genie/shared";
import { FilterDrawer, type DiscoveryFilterState } from "../components/FilterDrawer";
import { RestaurantCard } from "../components/RestaurantCard";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import {
  api,
  ApiClientError,
  discoveryApi,
  trackingApi,
  type ActiveOrderSummary,
  type AddressRecord,
  type DiscoveryFiltersMetadata,
  type RecommendationSection,
  type RestaurantSummaryView
} from "../lib/api";

const INITIAL_FILTERS: DiscoveryFilterState = {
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
};

export function DiscoverPage() {
  const { auth } = useAuth();
  const { addItem, mutating } = useCart();
  const navigate = useNavigate();

  const [city, setCity] = useState<City>(auth?.profile.city ?? "Bengaluru");
  const [addresses, setAddresses] = useState<AddressRecord[]>([]);
  const [addressId, setAddressId] = useState<string>("");
  const [searchInput, setSearchInput] = useState("");
  const [filters, setFilters] = useState<DiscoveryFilterState>(INITIAL_FILTERS);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [metadata, setMetadata] = useState<DiscoveryFiltersMetadata | null>(null);
  const [activeOrders, setActiveOrders] = useState<ActiveOrderSummary[]>([]);
  const [recommendations, setRecommendations] = useState<RecommendationSection[]>([]);
  const [restaurants, setRestaurants] = useState<RestaurantSummaryView[]>([]);
  const [totalRestaurants, setTotalRestaurants] = useState(0);
  const [isApproximate, setIsApproximate] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (auth?.profile.city) {
      setCity(auth.profile.city);
    }
  }, [auth?.profile.city]);

  useEffect(() => {
    api
      .listAddresses()
      .then((res) => {
        setAddresses(res.addresses);
        const def = res.addresses.find((a) => a.isDefault);
        if (def) setAddressId(def.id);
      })
      .catch(() => {
        setAddresses([]);
      });
    trackingApi
      .listWithScope({ scope: "active", limit: 5 })
      .then((res) => setActiveOrders(res.orders))
      .catch(() => setActiveOrders([]));
  }, []);

  const loadDiscovery = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [metaRes, recRes, restRes] = await Promise.all([
        discoveryApi.getFilters(city),
        discoveryApi.getRecommendations({ city, addressId: addressId || undefined }),
        discoveryApi.getRestaurants({
          city,
          addressId: addressId || undefined,
          cuisine: filters.cuisine || undefined,
          diet: filters.diet || undefined,
          excludeAllergens: filters.excludeAllergens,
          minPrice: filters.minPrice || undefined,
          maxPrice: filters.maxPrice || undefined,
          minRating: filters.minRating || undefined,
          minSpice: filters.minSpice || undefined,
          maxSpice: filters.maxSpice || undefined,
          maxEta: filters.maxEta || undefined,
          maxDistanceKm: filters.maxDistanceKm || undefined,
          openOnly: filters.openOnly ? "true" : undefined,
          sortBy: filters.sortBy,
          limit: 12
        })
      ]);

      setMetadata(metaRes);
      setRecommendations(recRes.sections);
      setRestaurants(restRes.restaurants);
      setTotalRestaurants(restRes.pagination.total);
      setIsApproximate(restRes.deliveryContext.isApproximate);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load discovery.");
    } finally {
      setLoading(false);
    }
  }, [city, addressId, filters]);

  useEffect(() => {
    void loadDiscovery();
  }, [loadDiscovery]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.cuisine) count += 1;
    if (filters.diet) count += 1;
    if (filters.excludeAllergens.length > 0) count += 1;
    if (filters.minPrice || filters.maxPrice) count += 1;
    if (filters.minRating) count += 1;
    if (filters.minSpice !== "" || filters.maxSpice !== "") count += 1;
    if (filters.maxEta) count += 1;
    if (filters.openOnly) count += 1;
    return count;
  }, [filters]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const qs = new URLSearchParams();
    if (searchInput.trim()) qs.set("query", searchInput.trim());
    qs.set("city", city);
    if (addressId) qs.set("addressId", addressId);
    navigate(`/search?${qs.toString()}`);
  };

  if (!auth) return null;

  return (
    <div style={{ display: "grid", gap: "1.75rem", gridTemplateColumns: "minmax(0, 1fr)" }}>
      <section className="discover-hero">
        <div className="discover-top">
          <div>
            <h1 style={{ margin: 0, fontSize: "clamp(1.5rem, 3vw, 2.1rem)" }}>
              Hey {auth.user.name.split(" ")[0]}, what&apos;s on your mind today?
            </h1>
            <p className="muted" style={{ margin: "0.35rem 0 0" }}>
              {auth.profile.diet === "veg"
                ? "Vegetarian"
                : auth.profile.diet === "jain"
                  ? "Jain"
                  : auth.profile.diet === "eggetarian"
                    ? "Eggetarian"
                    : "All"}{" "}
              options around {city}
              {auth.profile.budget !== null ? ` within ₹${auth.profile.budget}` : ""}
              {auth.profile.allergens.length > 0
                ? ` · Excluding ${auth.profile.allergens.join(", ")}`
                : ""}
              {isApproximate ? " · Approximate city coordinates" : ""}
            </p>
          </div>

          <div className="location-controls">
            <label className="sr-only" htmlFor="discover-city">
              Delivery City
            </label>
            <div className="input-icon-wrap">
              <MapPin size={15} color="#ff6b35" />
              <select
                id="discover-city"
                className="select"
                value={city}
                onChange={(e) => {
                  setCity(e.target.value as City);
                  setAddressId("");
                }}
              >
                {SIX_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {addresses.length > 0 && (
              <select
                aria-label="Saved delivery address"
                className="select"
                value={addressId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setAddressId(nextId);
                  const found = addresses.find((a) => a.id === nextId);
                  if (found) setCity(found.city as City);
                }}
              >
                <option value="">City Reference ({city})</option>
                {addresses.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}: {a.city}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <form className="search-bar-row" onSubmit={handleSearchSubmit}>
          <div className="search-input-wrap">
            <Search size={18} color="#6b7280" />
            <input
              className="search-input"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search dishes, restaurants, or cuisines (e.g. Paneer, Biryani)..."
              aria-label="Search dishes or restaurants"
            />
          </div>
          <button type="submit" className="btn btn-primary">
            Search
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setDrawerOpen(true)}
          >
            <SlidersHorizontal size={16} />
            <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}</span>
          </button>
        </form>
      </section>

      {activeOrders.length > 0 && (
        <section data-testid="active-orders-section">
          <h2 className="section-title">Active Orders ({activeOrders.length})</h2>
          <div className="rec-strip">
            {activeOrders.map((ord) => (
              <div key={ord.orderId} className="rec-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                  <strong>{ord.restaurant.name}</strong>
                  <span className="badge-default">{ord.status}</span>
                </div>
                <p className="muted" style={{ margin: "0.2rem 0" }}>
                  {ord.progressPercentage}% · ~{Math.ceil(ord.remainingSeconds / 60)}m remaining
                </p>
                <Link
                  to={`/orders/${encodeURIComponent(ord.orderId)}/track`}
                  className="btn btn-primary btn-sm"
                >
                  Track Order
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {metadata && metadata.cuisines.length > 0 && (
        <section>
          <h2 className="section-title">Cuisines in {city}</h2>
          <div className="cuisine-strip">
            <button
              type="button"
              className={`chip ${filters.cuisine === "" ? "selected" : ""}`}
              onClick={() => setFilters((f) => ({ ...f, cuisine: "" }))}
            >
              All Cuisines
            </button>
            {metadata.cuisines.map((c) => (
              <button
                key={c}
                type="button"
                className={`chip ${filters.cuisine === c ? "selected" : ""}`}
                onClick={() =>
                  setFilters((f) => ({ ...f, cuisine: f.cuisine === c ? "" : c }))
                }
              >
                <Utensils size={13} style={{ marginRight: "0.3rem", verticalAlign: "middle" }} />
                {c}
              </button>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="chip-group">
          <button
            type="button"
            className={`chip ${filters.openOnly ? "selected" : ""}`}
            onClick={() => setFilters((f) => ({ ...f, openOnly: !f.openOnly }))}
          >
            Open Now
          </button>
          <button
            type="button"
            className={`chip ${filters.diet === "veg" ? "selected" : ""}`}
            onClick={() =>
              setFilters((f) => ({ ...f, diet: f.diet === "veg" ? "" : "veg" }))
            }
          >
            Vegetarian
          </button>
          <button
            type="button"
            className={`chip ${filters.diet === "jain" ? "selected" : ""}`}
            onClick={() =>
              setFilters((f) => ({ ...f, diet: f.diet === "jain" ? "" : "jain" }))
            }
          >
            Jain-Friendly
          </button>
          <button
            type="button"
            className={`chip ${filters.maxPrice === "300" ? "selected" : ""}`}
            onClick={() =>
              setFilters((f) => ({ ...f, maxPrice: f.maxPrice === "300" ? "" : "300" }))
            }
          >
            Under ₹300
          </button>
          <button
            type="button"
            className={`chip ${filters.maxEta === "30" ? "selected" : ""}`}
            onClick={() =>
              setFilters((f) => ({ ...f, maxEta: f.maxEta === "30" ? "" : "30" }))
            }
          >
            Under 30 Minutes
          </button>
          <button
            type="button"
            className={`chip ${filters.minRating === "4" ? "selected" : ""}`}
            onClick={() =>
              setFilters((f) => ({ ...f, minRating: f.minRating === "4" ? "" : "4" }))
            }
          >
            Rating 4+
          </button>
          <button
            type="button"
            className={`chip ${filters.minSpice === "4" ? "selected" : ""}`}
            onClick={() =>
              setFilters((f) => ({
                ...f,
                minSpice: f.minSpice === "4" ? "" : "4",
                maxSpice: ""
              }))
            }
          >
            Spicy
          </button>
          <button
            type="button"
            className={`chip ${filters.maxSpice === "2" ? "selected" : ""}`}
            onClick={() =>
              setFilters((f) => ({
                ...f,
                maxSpice: f.maxSpice === "2" ? "" : "2",
                minSpice: ""
              }))
            }
          >
            Less Spicy
          </button>
          {activeFilterCount > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setFilters(INITIAL_FILTERS)}
            >
              Clear Optional Filters
            </button>
          )}
        </div>
      </section>

      {recommendations.length > 0 && activeFilterCount === 0 && (
        <section style={{ display: "grid", gap: "1.25rem", gridTemplateColumns: "minmax(0, 1fr)" }}>
          {recommendations.slice(0, 3).map((section) => (
            <div key={section.id} style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", marginBottom: "0.65rem" }}>
                <Sparkles size={16} color="#ff6b35" />
                <h2 className="section-title" style={{ margin: 0 }}>{section.title}</h2>
              </div>
              <div className="rec-strip">
                {section.items.map((item) => (
                  <div key={item.dish.id} className="rec-card">
                    <Link
                      to={`/restaurants/${encodeURIComponent(item.restaurant.id)}`}
                      style={{ color: "inherit", textDecoration: "none" }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
                        <strong>{item.dish.name}</strong>
                        <span style={{ fontWeight: 700, color: "#ff6b35" }}>₹{item.dish.price}</span>
                      </div>
                      <p className="muted" style={{ margin: "0.2rem 0" }}>
                        {item.restaurant.name} · {item.restaurant.cuisine}
                      </p>
                    </Link>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.4rem", fontSize: "0.8rem" }}>
                      <span className="muted">
                        <Clock size={12} style={{ verticalAlign: "middle" }} /> {item.dish.estimatedDeliveryMinutes} min
                      </span>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={mutating || !item.dish.isAvailable || !item.restaurant.isOpen}
                        onClick={() => void addItem({ dishId: item.dish.id, quantity: 1 })}
                      >
                        <Plus size={13} />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      <section>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.85rem" }}>
          <h2 className="section-title" style={{ margin: 0 }}>
            Restaurants in {city} ({totalRestaurants})
          </h2>
          <Link to={`/search?city=${encodeURIComponent(city)}`} className="muted" style={{ display: "inline-flex", alignItems: "center", gap: "0.2rem" }}>
            <span>Full Search</span>
            <ChevronRight size={15} />
          </Link>
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            <span>{error}</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadDiscovery()}>
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="restaurant-grid">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="skeleton-card" aria-hidden="true" />
            ))}
          </div>
        ) : restaurants.length === 0 ? (
          <div className="card" style={{ textAlign: "center" }}>
            <h3 style={{ marginTop: 0 }}>No dishes match all your current preferences.</h3>
            <p className="muted">
              Try increasing the delivery time limit, adjusting the spice preference, changing the
              cuisine, or reviewing currently closed restaurants.
            </p>
            {activeFilterCount > 0 && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setFilters(INITIAL_FILTERS)}
              >
                Reset Optional Filters
              </button>
            )}
          </div>
        ) : (
          <div className="restaurant-grid">
            {restaurants.map((r) => (
              <RestaurantCard key={r.id} restaurant={r} />
            ))}
          </div>
        )}
      </section>

      <FilterDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        cuisines={metadata?.cuisines ?? []}
        savedDiet={auth.profile.diet}
        savedAllergens={auth.profile.allergens}
        filters={filters}
        onApply={setFilters}
        onReset={() => setFilters(INITIAL_FILTERS)}
      />
    </div>
  );
}

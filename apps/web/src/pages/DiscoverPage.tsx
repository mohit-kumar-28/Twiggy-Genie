import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudSun,
  Heart,
  MapPin,
  Plus,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Utensils
} from "lucide-react";
import { SIX_CITIES, type City } from "@twiggy-genie/shared";
import { DishDetailsModal } from "../components/DishDetailsModal";
import { FilterDrawer, type DiscoveryFilterState } from "../components/FilterDrawer";
import { RestaurantCard } from "../components/RestaurantCard";
import { EmptyState, ErrorState, FoodImage, Modal, PriceDisplay, Skeleton } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import {
  api,
  ApiClientError,
  contextApi,
  discoveryApi,
  preferencesApi,
  trackingApi,
  type ActiveOrderSummary,
  type AddressRecord,
  type DiscoveryFiltersMetadata,
  type DishView,
  type RecommendationSection,
  type RestaurantSummaryView
} from "../lib/api";
import { DISCOVER_CATEGORIES } from "../lib/foodImageResolver";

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

function getTimeOfDayGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good morning";
  if (hr < 17) return "Good afternoon";
  return "Good evening";
}

export function DiscoverPage() {
  const { auth } = useAuth();
  const { addItem, mutating } = useCart();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const catRailRef = useRef<HTMLDivElement>(null);

  const [city, setCity] = useState<City>(auth?.profile.city ?? "Bengaluru");
  const [addresses, setAddresses] = useState<AddressRecord[]>([]);
  const [addressId, setAddressId] = useState<string>("");
  const [searchInput, setSearchInput] = useState(searchParams.get("query") ?? "");
  const [filters, setFilters] = useState<DiscoveryFilterState>(() => ({
    ...INITIAL_FILTERS,
    cuisine: searchParams.get("cuisine") ?? ""
  }));
  const [page, setPage] = useState(1);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [locationModalOpen, setLocationModalOpen] = useState(false);

  const [metadata, setMetadata] = useState<DiscoveryFiltersMetadata | null>(null);
  const [activeOrders, setActiveOrders] = useState<ActiveOrderSummary[]>([]);
  const [recommendations, setRecommendations] = useState<RecommendationSection[]>([]);
  const [restaurants, setRestaurants] = useState<RestaurantSummaryView[]>([]);
  const [totalRestaurants, setTotalRestaurants] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isApproximate, setIsApproximate] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [contextBanner, setContextBanner] = useState<{
    mealLabel: string;
    weatherAvailable: boolean;
    weather: { temperatureC: number; condition: string; attribution: string } | null;
  } | null>(null);
  const [favRestaurantIds, setFavRestaurantIds] = useState<Set<string>>(new Set());
  const [usualDishes, setUsualDishes] = useState<
    Array<{
      dishId: string;
      dishName: string;
      restaurantName: string;
      orderCount: number;
      currentPricePaise: number;
      isCurrentlyEligible: boolean;
    }>
  >([]);
  const [selectedDish, setSelectedDish] = useState<{
    dish: DishView;
    cuisine: string;
    restaurantName: string;
    restaurantOpen: boolean;
  } | null>(null);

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
      .catch(() => setAddresses([]));

    trackingApi
      .listWithScope({ scope: "active", limit: 5 })
      .then((res) => setActiveOrders(res.orders))
      .catch(() => setActiveOrders([]));

    if (typeof preferencesApi?.getSummary === "function") {
      preferencesApi
        .getSummary()
        .then((sum) => {
          setFavRestaurantIds(new Set(sum.favorites.restaurants.map((r) => r.restaurantId)));
          setUsualDishes(sum.frequentDishes.slice(0, 3));
        })
        .catch(() => { });
    }
  }, []);

  useEffect(() => {
    if (typeof contextApi?.getContext !== "function") return;
    contextApi
      .getContext(city)
      .then((ctx) =>
        setContextBanner({
          mealLabel: ctx.mealLabel,
          weatherAvailable: ctx.weatherAvailable,
          weather: ctx.weather
        })
      )
      .catch(() => setContextBanner(null));
  }, [city]);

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
          query: searchParams.get("query") || undefined,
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
          page,
          limit: 12
        })
      ]);

      setMetadata(metaRes);
      setRecommendations(recRes.sections);
      setRestaurants(restRes.restaurants);
      setTotalRestaurants(restRes.pagination.total);
      setTotalPages(restRes.pagination.totalPages);
      setIsApproximate(restRes.deliveryContext.isApproximate);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load discovery.");
    } finally {
      setLoading(false);
    }
  }, [city, addressId, filters, page, searchParams]);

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

  const toggleFavorite = async (restaurantId: string) => {
    const isFav = favRestaurantIds.has(restaurantId);
    setFavRestaurantIds((prev) => {
      const next = new Set(prev);
      if (isFav) next.delete(restaurantId);
      else next.add(restaurantId);
      return next;
    });
    try {
      if (isFav) await preferencesApi.removeFavoriteRestaurant(restaurantId);
      else await preferencesApi.addFavoriteRestaurant(restaurantId);
    } catch {
      // Revert silently if unavailable
      setFavRestaurantIds((prev) => {
        const next = new Set(prev);
        if (isFav) next.add(restaurantId);
        else next.delete(restaurantId);
        return next;
      });
    }
  };

  if (!auth) return null;

  const firstName = auth.user.name.split(" ")[0] || auth.user.name;
  const activeAddress = addresses.find((a) => a.id === addressId);
  const dietLabel =
    auth.profile.diet === "veg"
      ? "Vegetarian"
      : auth.profile.diet === "jain"
        ? "Jain"
        : auth.profile.diet === "eggetarian"
          ? "Eggetarian"
          : "All cuisines";
  const visibleCategories = DISCOVER_CATEGORIES.filter((cat) =>
    cat.dietCompatible.includes(auth.profile.diet)
  );

  return (
    <div className="discover-page">
      {/* Compact Greeting + Location + Search Hero */}
      <section className="discover-hero">
        <div className="discover-top">
          <div className="discover-top-left">
            <div className="discover-loc-weather-row">
              <button
                type="button"
                className="discover-location-pill"
                onClick={() => setLocationModalOpen(true)}
                aria-label={`Change delivery location, currently ${activeAddress ? `${activeAddress.label} in ${city}` : city}`}
                data-testid="discover-location-trigger"
              >
                <MapPin size={14} aria-hidden="true" />
                <span>
                  {activeAddress ? `${activeAddress.label} · ${city}` : city}
                </span>
                <ChevronDown size={14} aria-hidden="true" />
              </button>

              {contextBanner?.weatherAvailable && contextBanner.weather && (
                <span className="discover-weather-pill">
                  <CloudSun size={13} aria-hidden="true" />
                  <span>
                    {Math.round(contextBanner.weather.temperatureC)}°C · {contextBanner.weather.condition}
                  </span>
                </span>
              )}
            </div>

            <h1 className="discover-heading">
              {getTimeOfDayGreeting()}, {firstName}
            </h1>

            <div className="discover-profile-summary-row">
              <span className="muted" style={{ fontSize: "0.86rem" }}>
                {dietLabel}
                {auth.profile.budget !== null
                  ? ` · Budget ₹${auth.profile.budget.toLocaleString("en-IN")}`
                  : ""}
                {isApproximate ? " · City center reference" : ""}
              </span>
              {auth.profile.allergens.length > 0 && (
                <Link
                  to="/profile"
                  className="discover-allergy-chip"
                  title="Saved allergen restrictions are automatically enforced"
                >
                  <ShieldAlert size={12} aria-hidden="true" />
                  <span>
                    Avoiding {auth.profile.allergens.map((a) => a.replace(/_/g, " ")).join(", ")}
                  </span>
                </Link>
              )}
            </div>
          </div>
        </div>

        <form className="search-bar-row" onSubmit={handleSearchSubmit}>
          <div className="search-input-wrap">
            <Search size={18} className="search-leading-icon" aria-hidden="true" />
            <input
              className="search-input"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search food or restaurants"
              aria-label="Search food or restaurants"
            />
          </div>
          <button type="submit" className="btn btn-primary discover-search-submit">
            Search
          </button>
          <button
            type="button"
            className="btn btn-secondary discover-filters-btn"
            onClick={() => setDrawerOpen(true)}
            aria-label={`Open filters${activeFilterCount > 0 ? ` (${activeFilterCount} active)` : ""}`}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span className="discover-filters-label">
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
            </span>
          </button>
        </form>

        {/* Compact Genie Assistant Strip */}
        <div className="discover-genie-banner">
          <div className="discover-genie-banner-copy">
            <span className="discover-genie-badge">
              <Sparkles size={13} aria-hidden="true" /> Genie AI
            </span>
            <span className="discover-genie-text">
              Not sure what to order? Ask Genie by craving, spice heat, or budget.
            </span>
          </div>
          <Link to="/genie" className="btn btn-primary btn-sm">
            <span>Ask Genie</span>
            <ArrowRight size={14} />
          </Link>
        </div>
      </section>

      {/* Active Orders Strip */}
      {activeOrders.length > 0 && (
        <section data-testid="active-orders-section">
          <h2 className="section-title">Active Orders ({activeOrders.length})</h2>
          <div className="discover-rec-grid">
            {activeOrders.map((ord) => (
              <div key={ord.orderId} className="card active-order-strip-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                  <strong>{ord.restaurant.name}</strong>
                  <span className="badge-default">{ord.status.replace(/_/g, " ")}</span>
                </div>
                <p className="muted" style={{ margin: "0.25rem 0 0.65rem", fontSize: "0.86rem" }}>
                  {ord.progressPercentage}% · ~{Math.ceil(ord.remainingSeconds / 60)} min remaining
                </p>
                <Link
                  to={`/orders/${encodeURIComponent(ord.orderId)}/track`}
                  className="btn btn-primary btn-sm"
                >
                  Track Live Order
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Visual Food Category Carousel */}
      <section>
        <div className="section-head">
          <div>
            <h2 className="section-title">What&apos;s on your mind?</h2>
          </div>
          <div className="carousel-arrows">
            <button
              type="button"
              className="ui-icon-btn ui-icon-btn-secondary"
              onClick={() => catRailRef.current?.scrollBy({ left: -280, behavior: "smooth" })}
              aria-label="Scroll categories left"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="ui-icon-btn ui-icon-btn-secondary"
              onClick={() => catRailRef.current?.scrollBy({ left: 280, behavior: "smooth" })}
              aria-label="Scroll categories right"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        <div ref={catRailRef} className="category-rail compact" data-testid="discover-category-rail">
          {visibleCategories.map((cat) => {
            const active = cat.filterType === "cuisine" && filters.cuisine === cat.filterValue;
            return (
              <button
                key={cat.id}
                type="button"
                className={`category-tile compact round-cat ${active ? "active" : ""}`}
                onClick={() => {
                  if (cat.filterType === "cuisine") {
                    setPage(1);
                    setFilters((f) => ({
                      ...f,
                      cuisine: f.cuisine === cat.filterValue ? "" : cat.filterValue
                    }));
                  } else {
                    navigate(`/search?city=${encodeURIComponent(city)}&query=${encodeURIComponent(cat.filterValue)}`);
                  }
                }}
              >
                <div className="category-tile-img round">
                  <img src={cat.imageSrc} alt={cat.label} width={88} height={88} loading="lazy" />
                </div>
                <strong className="category-tile-title">{cat.label}</strong>
              </button>
            );
          })}
        </div>
      </section>

      {/* Cuisines + Prioritized Quick Filter Chips */}
      <section style={{ display: "grid", gap: "0.65rem" }}>
        {metadata && metadata.cuisines.length > 0 && (
          <div className="cuisine-strip">
            <button
              type="button"
              className={`chip ${filters.cuisine === "" ? "selected" : ""}`}
              onClick={() => {
                setPage(1);
                setFilters((f) => ({ ...f, cuisine: "" }));
              }}
            >
              All cuisines
            </button>
            {metadata.cuisines.map((c) => (
              <button
                key={c}
                type="button"
                className={`chip ${filters.cuisine === c ? "selected" : ""}`}
                onClick={() => {
                  setPage(1);
                  setFilters((f) => ({ ...f, cuisine: f.cuisine === c ? "" : c }));
                }}
              >
                <Utensils size={13} aria-hidden="true" />
                <span>{c}</span>
              </button>
            ))}
          </div>
        )}

        <div className="chip-group discover-quick-chips">
          <button
            type="button"
            className={`chip ${filters.openOnly ? "selected" : ""}`}
            onClick={() => { setPage(1); setFilters((f) => ({ ...f, openOnly: !f.openOnly })); }}
          >
            Open now
          </button>
          <button
            type="button"
            className={`chip ${filters.diet === "veg" ? "selected" : ""}`}
            onClick={() => { setPage(1); setFilters((f) => ({ ...f, diet: f.diet === "veg" ? "" : "veg" })); }}
          >
            Vegetarian
          </button>
          <button
            type="button"
            className={`chip ${filters.diet === "jain" ? "selected" : ""}`}
            onClick={() => { setPage(1); setFilters((f) => ({ ...f, diet: f.diet === "jain" ? "" : "jain" })); }}
          >
            Jain
          </button>
          <button
            type="button"
            className={`chip ${filters.maxPrice === "300" ? "selected" : ""}`}
            onClick={() => { setPage(1); setFilters((f) => ({ ...f, maxPrice: f.maxPrice === "300" ? "" : "300" })); }}
          >
            Under ₹300
          </button>
          <button
            type="button"
            className={`chip ${filters.maxEta === "30" ? "selected" : ""}`}
            onClick={() => { setPage(1); setFilters((f) => ({ ...f, maxEta: f.maxEta === "30" ? "" : "30" })); }}
          >
            Fast delivery
          </button>
          <button
            type="button"
            className={`chip ${filters.minRating === "4" ? "selected" : ""}`}
            onClick={() => { setPage(1); setFilters((f) => ({ ...f, minRating: f.minRating === "4" ? "" : "4" })); }}
          >
            Rating 4+
          </button>
          {activeFilterCount > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setPage(1);
                setFilters(INITIAL_FILTERS);
              }}
            >
              Reset filters
            </button>
          )}
        </div>
      </section>

      {/* Frequent Usual Picks (only when user has real delivered history) */}
      {usualDishes.length > 0 && activeFilterCount === 0 && (
        <section>
          <div className="section-head">
            <h2 className="section-title">
              <Heart size={17} style={{ color: "var(--color-accent-text)" }} aria-hidden="true" />
              <span>Your Usual Favorites</span>
            </h2>
            <Link to="/preferences" className="muted" style={{ fontSize: "0.86rem" }}>
              Manage Memory →
            </Link>
          </div>
          <div className="discover-rec-grid">
            {usualDishes.map((u) => (
              <div key={u.dishId} className="rec-card-v2">
                <FoodImage dishName={u.dishName} width={76} height={76} className="rec-card-v2-img" />
                <div className="rec-card-v2-body">
                  <strong>{u.dishName}</strong>
                  <span className="muted">{u.restaurantName} · Ordered {u.orderCount}×</span>
                  <div className="rec-card-v2-foot">
                    <PriceDisplay paise={u.currentPricePaise} emphasis />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={mutating || !u.isCurrentlyEligible}
                      onClick={() => void addItem({ dishId: u.dishId, quantity: 1 })}
                    >
                      <Plus size={13} />
                      <span>{u.isCurrentlyEligible ? "Add" : "Restricted"}</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Contextual & Personalized Recommendations */}
      {recommendations.length > 0 && activeFilterCount === 0 && (
        <section style={{ display: "grid", gap: "1.5rem" }}>
          {recommendations.slice(0, 3).map((section) => (
            <div key={section.id}>
              <div className="section-head">
                <h2 className="section-title">
                  <Sparkles size={17} style={{ color: "var(--color-accent-text)" }} aria-hidden="true" />
                  <span>{section.title}</span>
                </h2>
              </div>
              <div className="discover-rec-grid">
                {section.items.slice(0, 6).map((item) => (
                  <article key={item.dish.id} className="rec-card-v2">
                    <button
                      type="button"
                      className="rec-card-v2-img-btn"
                      onClick={() =>
                        setSelectedDish({
                          dish: item.dish,
                          cuisine: item.restaurant.cuisine,
                          restaurantName: item.restaurant.name,
                          restaurantOpen: item.restaurant.isOpen
                        })
                      }
                      aria-label={`Inspect ${item.dish.name}`}
                    >
                      <FoodImage
                        dishName={item.dish.name}
                        cuisine={item.restaurant.cuisine}
                        vegType={item.dish.vegType}
                        jainFriendly={item.dish.jainFriendly}
                        width={84}
                        height={84}
                        className="rec-card-v2-img"
                      />
                    </button>
                    <div className="rec-card-v2-body">
                      <button
                        type="button"
                        className="dish-card-title-btn"
                        onClick={() =>
                          setSelectedDish({
                            dish: item.dish,
                            cuisine: item.restaurant.cuisine,
                            restaurantName: item.restaurant.name,
                            restaurantOpen: item.restaurant.isOpen
                          })
                        }
                      >
                        <strong>{item.dish.name}</strong>
                      </button>
                      <Link
                        to={`/restaurants/${encodeURIComponent(item.restaurant.id)}`}
                        className="muted"
                        style={{ fontSize: "0.82rem" }}
                      >
                        {item.restaurant.name} · {item.restaurant.cuisine}
                      </Link>
                      <div className="rec-card-v2-foot">
                        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                          <PriceDisplay rupees={item.dish.price} emphasis />
                          <span className="muted" style={{ fontSize: "0.78rem" }}>
                            <Clock size={11} style={{ verticalAlign: "middle" }} /> {item.dish.estimatedDeliveryMinutes}m
                          </span>
                        </div>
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
                  </article>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Main Restaurant Grid */}
      <section>
        <div className="section-head">
          <h2 className="section-title">
            Restaurants in {city} ({totalRestaurants})
          </h2>
          <Link to={`/search?city=${encodeURIComponent(city)}`} className="muted" style={{ display: "inline-flex", alignItems: "center", gap: "0.2rem", fontSize: "0.9rem" }}>
            <span>Full Search</span>
            <ChevronRight size={15} />
          </Link>
        </div>

        {error && (
          <ErrorState message={error} onRetry={() => void loadDiscovery()} />
        )}

        {loading ? (
          <div className="restaurant-grid">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="card" style={{ display: "grid", gap: "0.75rem" }}>
                <Skeleton height={156} radius="12px" />
                <Skeleton height={18} width="70%" />
                <Skeleton height={14} width="50%" />
              </div>
            ))}
          </div>
        ) : restaurants.length === 0 ? (
          <EmptyState
            title="No dishes match all your current preferences."
            description="Try increasing your delivery ETA window, adjusting spice levels, or clearing optional filters."
            action={
              activeFilterCount > 0 ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setFilters(INITIAL_FILTERS)}
                >
                  Reset Optional Filters
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="restaurant-grid">
              {restaurants.map((r) => (
                <RestaurantCard
                  key={r.id}
                  restaurant={r}
                  isFavorite={favRestaurantIds.has(r.id)}
                  onToggleFavorite={(id) => void toggleFavorite(id)}
                />
              ))}
            </div>

            {totalPages > 1 && (
              <div className="pagination-row">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <span className="muted" style={{ fontSize: "0.86rem" }}>
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}

        {contextBanner?.weatherAvailable && contextBanner.weather && (
          <p className="muted" style={{ marginTop: "1rem", fontSize: "0.75rem" }}>
            {contextBanner.weather.attribution}
          </p>
        )}
      </section>

      <FilterDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        cuisines={metadata?.cuisines ?? []}
        savedDiet={auth.profile.diet}
        savedAllergens={auth.profile.allergens}
        filters={filters}
        onApply={(next) => {
          setPage(1);
          setFilters(next);
        }}
        onReset={() => {
          setPage(1);
          setFilters(INITIAL_FILTERS);
        }}
      />

      <Modal
        open={locationModalOpen}
        onClose={() => setLocationModalOpen(false)}
        title="Choose delivery location"
        subtitle="Select your active city or saved delivery address."
        testId="discover-location-modal"
      >
        <div style={{ display: "grid", gap: "1rem" }}>
          <div className="field">
            <label htmlFor="discover-city">Delivery City</label>
            <select
              id="discover-city"
              className="select"
              value={city}
              onChange={(e) => {
                setCity(e.target.value as City);
                setAddressId("");
                setPage(1);
                setLocationModalOpen(false);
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
            <div style={{ display: "grid", gap: "0.5rem" }}>
              <span className="muted" style={{ fontSize: "0.84rem", fontWeight: 600 }}>
                Saved delivery addresses
              </span>
              {addresses.map((a) => {
                const selected = addressId === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    className={`location-sheet-addr ${selected ? "selected" : ""}`}
                    onClick={() => {
                      setAddressId(a.id);
                      setCity(a.city as City);
                      setPage(1);
                      setLocationModalOpen(false);
                    }}
                  >
                    <div>
                      <strong>{a.label} · {a.city}</strong>
                      <div className="muted" style={{ fontSize: "0.82rem" }}>{a.addressLine}</div>
                    </div>
                    {selected && <span className="badge-default">Active</span>}
                  </button>
                );
              })}
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "0.5rem", borderTop: "1px solid var(--color-border)" }}>
            <Link to="/addresses" className="btn btn-secondary btn-sm" onClick={() => setLocationModalOpen(false)}>
              Manage addresses
            </Link>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setLocationModalOpen(false)}>
              Done
            </button>
          </div>
        </div>
      </Modal>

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

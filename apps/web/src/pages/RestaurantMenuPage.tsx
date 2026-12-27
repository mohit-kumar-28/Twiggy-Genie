import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Clock, Heart, MapPin, ShoppingBag, Star } from "lucide-react";
import { SPICE_LEVEL_LABELS } from "@twiggy-genie/shared";
import { CartSummary } from "../components/CartSummary";
import { DishCard } from "../components/DishCard";
import { DishDetailsModal } from "../components/DishDetailsModal";
import { EmptyState, ErrorState, FoodImage, SearchInput, Skeleton } from "../components/ui";
import { useCart } from "../context/CartContext";
import { ApiClientError, discoveryApi, preferencesApi, type DishView } from "../lib/api";

export function RestaurantMenuPage() {
  const { restaurantId } = useParams<{ restaurantId: string }>();
  const { cart, itemCount, openDrawer, error: cartError, clearError } = useCart();

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [jainOnly, setJainOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState("");
  const [maxSpice, setMaxSpice] = useState("");
  const [selectedDish, setSelectedDish] = useState<DishView | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);

  const [restaurant, setRestaurant] = useState<{
    id: string;
    name: string;
    cuisine: string;
    city: string;
    rating: number;
    openHours: string;
    closingHours: string;
    isOvernight: boolean;
    isOpen: boolean;
    nextOpeningTime: string | null;
    distanceKm: number;
  } | null>(null);
  const [dishes, setDishes] = useState<DishView[]>([]);
  const [totalDishes, setTotalDishes] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!restaurantId || typeof preferencesApi?.getSummary !== "function") return;
    preferencesApi
      .getSummary()
      .then((sum) => {
        setIsFavorite(sum.favorites.restaurants.some((r) => r.restaurantId === restaurantId));
      })
      .catch(() => { });
  }, [restaurantId]);

  useEffect(() => {
    if (!restaurantId) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    discoveryApi
      .getRestaurantMenu(
        restaurantId,
        {
          query: debouncedQuery || undefined,
          vegOnly: vegOnly ? "true" : undefined,
          jainFriendly: jainOnly ? "true" : undefined,
          maxPrice: maxPrice || undefined,
          maxSpice: maxSpice || undefined,
          limit: 50
        },
        controller.signal
      )
      .then((res) => {
        setRestaurant(res.restaurant);
        setDishes(res.dishes);
        setTotalDishes(res.pagination.total);
      })
      .catch((err) => {
        if ((err as { name?: string }).name === "AbortError") return;
        setError(err instanceof ApiClientError ? err.message : "Failed to load menu.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [restaurantId, debouncedQuery, vegOnly, jainOnly, maxPrice, maxSpice]);

  // Honest grouping using verified vegType when dataset omits menu category labels
  const groupedDishes = useMemo(() => {
    const veg = dishes.filter((d) => d.vegType === "veg");
    const egg = dishes.filter((d) => d.vegType === "egg");
    const nonveg = dishes.filter((d) => d.vegType === "nonveg");
    const groups: Array<{ id: string; label: string; items: DishView[] }> = [];
    if (veg.length > 0) groups.push({ id: "veg", label: "Vegetarian Picks", items: veg });
    if (egg.length > 0) groups.push({ id: "egg", label: "Eggetarian Dishes", items: egg });
    if (nonveg.length > 0) groups.push({ id: "nonveg", label: "Non-Vegetarian Specialties", items: nonveg });
    return groups;
  }, [dishes]);

  const toggleFavorite = async () => {
    if (!restaurantId) return;
    const next = !isFavorite;
    setIsFavorite(next);
    try {
      if (next) await preferencesApi.addFavoriteRestaurant(restaurantId);
      else await preferencesApi.removeFavoriteRestaurant(restaurantId);
    } catch {
      setIsFavorite(!next);
    }
  };

  if (error) {
    return (
      <div style={{ display: "grid", gap: "1rem" }}>
        <ErrorState message={error} />
        <Link to="/discover" className="btn btn-secondary btn-sm" style={{ width: "fit-content" }}>
          <ArrowLeft size={15} /> Back to Discover
        </Link>
      </div>
    );
  }

  return (
    <div className="menu-page-wrap">
      <Link to="/discover" className="muted" style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem", fontSize: "0.9rem" }}>
        <ArrowLeft size={15} /> Back to Discovery
      </Link>

      {restaurant && (
        <section className="card menu-hero-card">
          <div className="menu-hero-media">
            <FoodImage
              cuisine={restaurant.cuisine}
              dishName={restaurant.cuisine}
              width={280}
              height={176}
              alt={`Representative ${restaurant.cuisine} spread`}
              loading="eager"
            />
          </div>

          <div className="menu-hero-info">
            <div className="menu-hero-title-row">
              <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", flexWrap: "wrap" }}>
                <h1 style={{ margin: 0, fontSize: "clamp(1.35rem, 2.4vw, 1.85rem)" }}>{restaurant.name}</h1>
                <span className={`status-pill static ${restaurant.isOpen ? "open" : "closed"}`}>
                  {restaurant.isOpen
                    ? "Open Now"
                    : restaurant.nextOpeningTime
                      ? `Closed · Opens at ${restaurant.nextOpeningTime} IST`
                      : "Closed"}
                </span>
              </div>

              <button
                type="button"
                className={`btn btn-secondary btn-sm ${isFavorite ? "fav-btn-active" : ""}`}
                onClick={() => void toggleFavorite()}
                aria-pressed={isFavorite}
              >
                <Heart size={15} fill={isFavorite ? "currentColor" : "none"} />
                <span>{isFavorite ? "Favorited" : "Favorite"}</span>
              </button>
            </div>

            <p className="muted" style={{ margin: "0.35rem 0 0.75rem" }}>
              {restaurant.cuisine} · {restaurant.city} · Hours {restaurant.openHours} IST
              {restaurant.isOvernight ? " (Overnight kitchen)" : ""}
            </p>

            <div className="restaurant-meta">
              <span className="rating-pill">
                <Star size={13} fill="currentColor" aria-hidden="true" />
                <span>{restaurant.rating.toFixed(1)}</span>
              </span>
              <span>
                <MapPin size={14} aria-hidden="true" /> {restaurant.distanceKm.toFixed(1)} km away
              </span>
              {dishes[0] && (
                <span>
                  <Clock size={14} aria-hidden="true" /> ~{dishes[0].estimatedDeliveryMinutes} min delivery
                </span>
              )}
            </div>

            {!restaurant.isOpen && (
              <div className="alert alert-warning" style={{ marginTop: "0.85rem" }}>
                This restaurant is currently closed. You can browse the menu, while immediate ordering is disabled.
              </div>
            )}
          </div>
        </section>
      )}

      <div className={`menu-layout-grid ${groupedDishes.length > 1 ? "has-cat-aside" : ""}`}>
        {groupedDishes.length > 1 && (
          <aside className="menu-cat-aside" aria-label="Menu sections sidebar">
            <div className="card menu-cat-aside-card">
              <strong style={{ fontSize: "0.86rem", color: "var(--color-text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                Menu sections
              </strong>
              <nav className="menu-cat-aside-list" aria-label="Verified dish groups">
                {groupedDishes.map((g) => (
                  <a key={g.id} href={`#menu-sec-${g.id}`} className="menu-cat-aside-link">
                    <span>{g.label}</span>
                    <span className="tag-soft">{g.items.length}</span>
                  </a>
                ))}
              </nav>
            </div>
          </aside>
        )}

        <div className="menu-main-col">
          {/* Sticky Menu Filter Controls */}
          <section className="card menu-filters-bar">
            <div className="menu-filters-top">
              <SearchInput
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onClear={() => setQuery("")}
                placeholder="Search this menu"
                aria-label="Search restaurant menu"
              />
              <div className="chip-group" style={{ alignItems: "center" }}>
                <button
                  type="button"
                  className={`chip ${vegOnly ? "selected" : ""}`}
                  onClick={() => setVegOnly((v) => !v)}
                >
                  Vegetarian
                </button>
                <button
                  type="button"
                  className={`chip ${jainOnly ? "selected" : ""}`}
                  onClick={() => setJainOnly((v) => !v)}
                >
                  Jain-Friendly
                </button>
                <select
                  aria-label="Max price"
                  className="select"
                  style={{ width: "auto" }}
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                >
                  <option value="">Any Price</option>
                  <option value="200">Under ₹200</option>
                  <option value="300">Under ₹300</option>
                  <option value="500">Under ₹500</option>
                </select>
                <select
                  aria-label="Max spice level"
                  className="select"
                  style={{ width: "auto" }}
                  value={maxSpice}
                  onChange={(e) => setMaxSpice(e.target.value)}
                >
                  <option value="">Any Spice</option>
                  {[0, 1, 2, 3, 4, 5].map((lvl) => (
                    <option key={lvl} value={lvl}>
                      Up to {lvl} ({SPICE_LEVEL_LABELS[lvl]})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {groupedDishes.length > 1 && (
              <nav className="menu-cat-nav menu-cat-nav-mobile" aria-label="Menu sections">
                {groupedDishes.map((g) => (
                  <a key={g.id} href={`#menu-sec-${g.id}`} className="tag-soft">
                    {g.label} ({g.items.length})
                  </a>
                ))}
              </nav>
            )}
          </section>

          <section style={{ display: "grid", gap: "1.25rem" }}>
            <h2 className="section-title" style={{ margin: 0 }}>
              Compatible Menu Items ({totalDishes})
            </h2>

            {cartError && (
              <div className="alert alert-error" role="alert" style={{ justifyContent: "space-between" }}>
                <span>{cartError}</span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={clearError}>
                  Dismiss
                </button>
              </div>
            )}

            {loading ? (
              <div className="menu-dish-grid">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="card" style={{ display: "grid", gap: "0.6rem" }}>
                    <Skeleton height={20} width="55%" />
                    <Skeleton height={16} width="35%" />
                    <Skeleton height={64} />
                  </div>
                ))}
              </div>
            ) : dishes.length === 0 ? (
              <EmptyState
                title="No compatible dishes match your menu filters."
                description="Try clearing your search or price/spice limits."
              />
            ) : (
              groupedDishes.map((group) => (
                <div key={group.id} id={`menu-sec-${group.id}`} className="menu-section-anchor" style={{ display: "grid", gap: "0.75rem" }}>
                  <h3 className="menu-group-heading">
                    {group.label} <span className="muted">({group.items.length})</span>
                  </h3>
                  <div className="menu-dish-grid">
                    {group.items.map((dish) => (
                      <DishCard
                        key={dish.id}
                        dish={dish}
                        cuisine={restaurant?.cuisine}
                        restaurantOpen={restaurant?.isOpen ?? true}
                        onSelectDetails={setSelectedDish}
                      />
                    ))}
                  </div>
                </div>
              ))
            )}
          </section>
        </div>

        {/* Sticky Desktop Cart Summary */}
        <aside className="menu-cart-aside" data-testid="menu-cart-sidebar" aria-label="Menu cart summary">
          <div className="card menu-cart-sticky">
            {cart && cart.items.length > 0 ? (
              <>
                <h3 style={{ marginTop: 0, marginBottom: "0.35rem" }}>
                  Your Cart ({itemCount})
                </h3>
                <p className="muted" style={{ marginTop: 0, fontSize: "0.85rem" }}>
                  {cart.restaurant?.name}
                </p>
                <div style={{ display: "grid", gap: "0.4rem", marginBottom: "0.85rem", fontSize: "0.88rem" }}>
                  {cart.items.map((it) => (
                    <div key={it.id} style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
                      <span>{it.quantity} × {it.dishName}</span>
                      <strong>₹{it.lineTotalRupees.toLocaleString("en-IN")}</strong>
                    </div>
                  ))}
                </div>
                <CartSummary
                  pricing={cart.pricing}
                  estimatedDeliveryMinutes={cart.estimatedDeliveryMinutes}
                  totalTestId="menu-cart-total"
                />
                <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.9rem" }}>
                  <Link to="/checkout" className="btn btn-primary" style={{ flex: 1 }}>
                    Review order
                  </Link>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={openDrawer}>
                    Edit
                  </button>
                </div>
              </>
            ) : (
              <div style={{ textAlign: "center", padding: "1.15rem 0.6rem" }}>
                <ShoppingBag size={30} style={{ color: "var(--color-accent-text)", marginBottom: "0.55rem" }} />
                <strong style={{ display: "block", marginBottom: "0.25rem" }}>Start your order</strong>
                <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
                  Tap Add on any dish from {restaurant?.name ?? "this kitchen"} to preview delivery pricing and budget fit.
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Mobile Floating Cart Bar */}
      {itemCount > 0 && cart && (
        <div className="mobile-floating-cart-bar">
          <div>
            <strong>{itemCount} item{itemCount > 1 ? "s" : ""} in cart</strong>
            <span className="muted" style={{ display: "block", fontSize: "0.8rem" }}>
              Total ₹{cart.pricing.totalAmountRupees}
            </span>
          </div>
          <Link to="/cart" className="btn btn-primary btn-sm">
            View Cart →
          </Link>
        </div>
      )}

      <DishDetailsModal
        dish={selectedDish}
        cuisine={restaurant?.cuisine}
        restaurantName={restaurant?.name}
        restaurantOpen={restaurant?.isOpen ?? true}
        onClose={() => setSelectedDish(null)}
      />
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ChevronDown, ChevronUp, Clock, Flame, MapPin, Plus, Search, Star } from "lucide-react";
import { SPICE_LEVEL_LABELS } from "@twiggy-genie/shared";
import { useCart } from "../context/CartContext";
import { ApiClientError, discoveryApi, type DishView } from "../lib/api";

export function RestaurantMenuPage() {
  const { restaurantId } = useParams<{ restaurantId: string }>();
  const { addItem, mutating, error: cartError, clearError } = useCart();

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [jainOnly, setJainOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState("");
  const [maxSpice, setMaxSpice] = useState("");
  const [expandedDishId, setExpandedDishId] = useState<string | null>(null);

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

  if (error) {
    return (
      <div className="card">
        <div className="alert alert-error" role="alert">
          {error}
        </div>
        <Link to="/discover" className="btn btn-secondary btn-sm" style={{ marginTop: "1rem" }}>
          <ArrowLeft size={15} /> Back to Discover
        </Link>
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      <Link to="/discover" className="muted" style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
        <ArrowLeft size={15} /> Back to Discovery
      </Link>

      {restaurant && (
        <section className="card">
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "1rem" }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", flexWrap: "wrap" }}>
                <h1 style={{ margin: 0, fontSize: "1.6rem" }}>{restaurant.name}</h1>
                <span className={`status-pill static ${restaurant.isOpen ? "open" : "closed"}`}>
                  {restaurant.isOpen
                    ? "Open Now"
                    : restaurant.nextOpeningTime
                      ? `Closed · Opens at ${restaurant.nextOpeningTime} IST`
                      : "Closed"}
                </span>
              </div>
              <p className="muted" style={{ margin: "0.3rem 0 0" }}>
                {restaurant.cuisine} · {restaurant.city} · Hours {restaurant.openHours} IST
                {restaurant.isOvernight ? " (Overnight)" : ""}
              </p>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
              <span className="rating-pill">
                <Star size={14} fill="currentColor" />
                <span>{restaurant.rating.toFixed(1)}</span>
              </span>
              <span className="muted">
                <MapPin size={14} style={{ verticalAlign: "middle" }} /> {restaurant.distanceKm.toFixed(1)} km
              </span>
            </div>
          </div>
        </section>
      )}

      <section className="card" style={{ display: "grid", gap: "0.85rem" }}>
        <div className="search-input-wrap">
          <Search size={17} color="#6b7280" />
          <input
            className="search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search this restaurant's menu..."
            aria-label="Search restaurant menu"
          />
        </div>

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
      </section>

      <section>
        <h2 className="section-title">Compatible Menu Items ({totalDishes})</h2>
        {cartError && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: "0.85rem", justifyContent: "space-between" }}>
            <span>{cartError}</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={clearError}>
              Dismiss
            </button>
          </div>
        )}
        {loading ? (
          <div className="card-list">
            {[1, 2, 3].map((n) => (
              <div key={n} className="skeleton-card" style={{ height: "110px" }} aria-hidden="true" />
            ))}
          </div>
        ) : dishes.length === 0 ? (
          <div className="card" style={{ textAlign: "center" }}>
            <h3 style={{ marginTop: 0 }}>No compatible dishes match your menu filters.</h3>
            <p className="muted">Try clearing the menu search or price/spice limits.</p>
          </div>
        ) : (
          <div className="card-list">
            {dishes.map((dish) => {
              const expanded = expandedDishId === dish.id;
              return (
                <article key={dish.id} className="card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "1rem" }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                        <span className={`tag-diet ${dish.vegType}`}>{dish.vegType.toUpperCase()}</span>
                        {dish.jainFriendly && <span className="tag-diet jain">Jain-Friendly</span>}
                        <strong style={{ fontSize: "1.05rem" }}>{dish.name}</strong>
                      </div>

                      <div className="restaurant-meta" style={{ marginTop: "0.45rem" }}>
                        <span style={{ fontWeight: 700, color: "var(--text)" }}>₹{dish.price}</span>
                        <span>
                          <Flame size={13} color="#ff6b35" /> {dish.spiceLabel} ({dish.spiceLevel}/5)
                        </span>
                        <span>
                          <Clock size={13} /> Prep {dish.prepTimeMinutes}m · ETA {dish.estimatedDeliveryMinutes}m
                        </span>
                        <span>
                          <Star size={13} color="#d97706" /> {dish.rating.toFixed(1)}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={mutating || !dish.isAvailable || !restaurant?.isOpen}
                        onClick={() => void addItem({ dishId: dish.id, quantity: 1 })}
                        data-testid={`add-to-cart-${dish.id}`}
                      >
                        <Plus size={14} />
                        <span>Add</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setExpandedDishId(expanded ? null : dish.id)}
                        aria-expanded={expanded}
                      >
                        {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        <span>Details</span>
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div
                      style={{
                        marginTop: "0.85rem",
                        paddingTop: "0.85rem",
                        borderTop: "1px solid var(--border)",
                        fontSize: "0.88rem"
                      }}
                    >
                      <p style={{ margin: "0 0 0.35rem" }}>
                        <strong>Allergens:</strong>{" "}
                        {dish.allergens.length > 0 ? dish.allergens.join(", ") : "None listed in catalogue"}
                      </p>
                      <p style={{ margin: "0 0 0.35rem" }}>
                        <strong>Delivery Estimate:</strong> {dish.prepTimeMinutes} min prep +{" "}
                        {dish.travelTimeMinutes} min travel = {dish.estimatedDeliveryMinutes} min
                      </p>
                      <p className="muted" style={{ margin: 0 }}>
                        Authoritative pricing and guardrails are enforced on add.
                      </p>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

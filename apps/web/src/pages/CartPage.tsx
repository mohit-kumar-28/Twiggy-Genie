import { Link } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Clock, MapPin, ShoppingBag, Sparkles, Trash2 } from "lucide-react";
import { CartItemRow } from "../components/CartItemRow";
import { CartSummary } from "../components/CartSummary";
import { Alert, EmptyState, ErrorState, FoodImage, Skeleton } from "../components/ui";
import { useCart } from "../context/CartContext";

export function CartPage() {
  const {
    cart,
    loading,
    mutating,
    error,
    clearError,
    refreshCart,
    updateQuantity,
    removeItem,
    clearCart
  } = useCart();

  if (loading && !cart) {
    return (
      <div className="checkout-grid">
        <div className="card" style={{ display: "grid", gap: "0.75rem" }}>
          <Skeleton height={24} width="45%" />
          <Skeleton height={76} />
          <Skeleton height={76} />
        </div>
        <div className="card" style={{ display: "grid", gap: "0.75rem" }}>
          <Skeleton height={22} width="55%" />
          <Skeleton height={110} />
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      <div className="profile-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "clamp(1.4rem, 2.5vw, 1.85rem)" }}>Your Cart</h1>
          {cart && (
            <p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.9rem" }} data-testid="cart-location-subtitle">
              Delivering to{" "}
              {cart.deliveryContext.addressLabel
                ? `${cart.deliveryContext.addressLabel} · `
                : ""}
              {cart.deliveryContext.city}
              {cart.deliveryContext.isApproximate ? " (City center reference)" : ""}
            </p>
          )}
        </div>
        {cart && cart.items.length > 0 && (
          <button
            type="button"
            className="btn btn-danger btn-sm"
            disabled={mutating}
            onClick={() => void clearCart()}
          >
            <Trash2 size={15} aria-hidden="true" />
            <span>Clear Cart</span>
          </button>
        )}
      </div>

      {error && (
        <ErrorState
          message={error}
          onRetry={() => {
            clearError();
            void refreshCart();
          }}
        />
      )}

      {cart && !cart.validation.isValid && (
        <Alert variant="info" title="Cart notice">
          <ul style={{ margin: "0.25rem 0 0", paddingLeft: "1.1rem" }}>
            {cart.validation.warnings.map((w, idx) => (
              <li key={`${w.code}-${idx}`}>{w.message}</li>
            ))}
          </ul>
        </Alert>
      )}

      {!cart || cart.items.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag size={28} />}
          title="Your cart is empty"
          description="Discover restaurants in your city or ask Genie to put together an eligible meal within your budget."
          action={
            <>
              <Link to="/discover" className="btn btn-primary btn-sm">
                Discover Restaurants
              </Link>
              <Link to="/genie" className="btn btn-secondary btn-sm">
                <Sparkles size={14} /> Ask Genie
              </Link>
            </>
          }
        />
      ) : (
        <div className="checkout-grid">
          <div style={{ display: "grid", gap: "1.15rem", alignContent: "start" }}>
            {cart.restaurant && (
              <section className="card cart-rest-banner">
                <FoodImage
                  cuisine={cart.restaurant.cuisine}
                  dishName={cart.restaurant.cuisine}
                  width={72}
                  height={72}
                  className="cart-rest-thumb"
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Link to={`/restaurants/${encodeURIComponent(cart.restaurant.id)}`}>
                    <strong style={{ fontSize: "1.08rem" }}>{cart.restaurant.name}</strong>
                  </Link>
                  <p className="muted" style={{ margin: "0.15rem 0 0.4rem", fontSize: "0.86rem" }}>
                    {cart.restaurant.cuisine} · {cart.restaurant.city}
                  </p>
                  <div className="restaurant-meta">
                    <span>
                      <Clock size={13} aria-hidden="true" /> {cart.estimatedDeliveryMinutes ?? "—"} min ETA
                    </span>
                    <span>
                      <MapPin size={13} aria-hidden="true" /> {cart.restaurant.distanceKm.toFixed(1)} km
                    </span>
                  </div>
                </div>
                <Link
                  to={`/restaurants/${encodeURIComponent(cart.restaurant.id)}`}
                  className="btn btn-secondary btn-sm"
                >
                  <ArrowLeft size={14} /> Add More
                </Link>
              </section>
            )}

            <section className="card" style={{ display: "grid", gap: "0.85rem" }}>
              <h2 style={{ margin: 0, fontSize: "1.02rem" }}>Items ({cart.itemCount})</h2>
              {cart.items.map((item) => (
                <CartItemRow
                  key={item.id}
                  item={item}
                  cuisine={cart.restaurant?.cuisine}
                  disabled={mutating}
                  onUpdateQuantity={(id, qty) => void updateQuantity(id, qty)}
                  onRemove={(id) => void removeItem(id)}
                />
              ))}
            </section>
          </div>

          <aside className="checkout-aside">
            <section className="card menu-cart-sticky">
              <h2 style={{ marginTop: 0, marginBottom: "0.75rem", fontSize: "1.05rem" }}>
                Bill &amp; Budget Summary
              </h2>
              <CartSummary pricing={cart.pricing} estimatedDeliveryMinutes={cart.estimatedDeliveryMinutes} />
              <div style={{ marginTop: "1rem", display: "grid", gap: "0.55rem" }}>
                {cart.validation.isValid && cart.restaurant?.isOpen ? (
                  <Link
                    to="/checkout"
                    className="btn btn-primary btn-lg"
                    style={{ width: "100%" }}
                    data-testid="proceed-to-checkout-btn"
                  >
                    Review Order &amp; Checkout
                  </Link>
                ) : (
                  <button type="button" className="btn btn-primary btn-lg" disabled style={{ width: "100%" }}>
                    <AlertTriangle size={16} /> Resolve warnings to checkout
                  </button>
                )}
              </div>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}

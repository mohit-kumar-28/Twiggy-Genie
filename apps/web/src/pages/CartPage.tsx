import { Link } from "react-router-dom";
import { AlertTriangle, Clock, MapPin, ShoppingBag, Trash2 } from "lucide-react";
import { CartItemRow } from "../components/CartItemRow";
import { CartSummary } from "../components/CartSummary";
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
      <div className="narrow">
        <div className="skeleton-card" style={{ height: "220px" }} aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="narrow" style={{ display: "grid", gap: "1.25rem" }}>
      <div className="profile-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "1.55rem" }}>Your Cart</h1>
          {cart && (
            <p className="muted" style={{ margin: "0.2rem 0 0" }}>
              Version {cart.version} · {cart.deliveryContext.city}
              {cart.deliveryContext.isApproximate ? " (City reference)" : ""}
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
            <Trash2 size={15} />
            <span>Clear Cart</span>
          </button>
        )}
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ justifyContent: "space-between" }}>
          <span>{error}</span>
          <div style={{ display: "flex", gap: "0.4rem" }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={clearError}>
              Dismiss
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void refreshCart()}>
              Retry
            </button>
          </div>
        </div>
      )}

      {cart && !cart.validation.isValid && (
        <div className="alert alert-info" role="status">
          <AlertTriangle size={16} />
          <div>
            <strong>Cart warnings:</strong>
            <ul style={{ margin: "0.25rem 0 0", paddingLeft: "1.1rem" }}>
              {cart.validation.warnings.map((w, idx) => (
                <li key={`${w.code}-${idx}`}>{w.message}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {!cart || cart.items.length === 0 ? (
        <div className="card" style={{ textAlign: "center", padding: "2.25rem 1.5rem" }}>
          <ShoppingBag size={32} color="#ff6b35" />
          <h2 style={{ marginBottom: "0.35rem" }}>Your cart is empty</h2>
          <p className="muted" style={{ marginTop: 0 }}>
            Discover restaurants in your city and add dishes that match your preferences.
          </p>
          <Link to="/discover" className="btn btn-primary btn-sm">
            Discover Restaurants
          </Link>
        </div>
      ) : (
        <>
          {cart.restaurant && (
            <section className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
                <div>
                  <Link to={`/restaurants/${encodeURIComponent(cart.restaurant.id)}`}>
                    <strong style={{ fontSize: "1.1rem" }}>{cart.restaurant.name}</strong>
                  </Link>
                  <p className="muted" style={{ margin: "0.2rem 0 0" }}>
                    {cart.restaurant.cuisine} · {cart.restaurant.city}
                  </p>
                </div>
                <div className="restaurant-meta">
                  <span>
                    <Clock size={14} /> {cart.estimatedDeliveryMinutes ?? "—"} min ETA
                  </span>
                  <span>
                    <MapPin size={14} /> {cart.restaurant.distanceKm.toFixed(1)} km
                  </span>
                </div>
              </div>
            </section>
          )}

          <section className="card" style={{ display: "grid", gap: "0.85rem" }}>
            {cart.items.map((item) => (
              <CartItemRow
                key={item.id}
                item={item}
                disabled={mutating}
                onUpdateQuantity={(id, qty) => void updateQuantity(id, qty)}
                onRemove={(id) => void removeItem(id)}
              />
            ))}
          </section>

          <section className="card">
            <CartSummary pricing={cart.pricing} />
            <div style={{ marginTop: "1rem", display: "flex", justifyContent: "flex-end" }}>
              {cart.validation.isValid && cart.restaurant?.isOpen ? (
                <Link
                  to="/checkout"
                  className="btn btn-primary"
                  data-testid="proceed-to-checkout-btn"
                >
                  Proceed to Checkout
                </Link>
              ) : (
                <button type="button" className="btn btn-primary" disabled>
                  Proceed to Checkout
                </button>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

import { useEffect } from "react";
import { Link } from "react-router-dom";
import { ShoppingBag, X } from "lucide-react";
import { useCart } from "../context/CartContext";
import { CartItemRow } from "./CartItemRow";
import { CartSummary } from "./CartSummary";

export function CartDrawer() {
  const {
    cart,
    drawerOpen,
    closeDrawer,
    mutating,
    error,
    clearError,
    updateQuantity,
    removeItem,
    clearCart
  } = useCart();

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") closeDrawer();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen, closeDrawer]);

  if (!drawerOpen) return null;

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Cart drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeDrawer();
      }}
    >
      <div className="drawer-panel">
        <div className="drawer-header">
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <ShoppingBag size={18} color="#ff6b35" />
            <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Your Cart</h2>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={closeDrawer}
            aria-label="Close cart drawer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="drawer-body" style={{ display: "grid", gap: "1rem" }}>
          {error && (
            <div className="alert alert-error" role="alert">
              <span>{error}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={clearError}>
                Dismiss
              </button>
            </div>
          )}

          {!cart || cart.items.length === 0 ? (
            <div style={{ textAlign: "center", padding: "2rem 0.5rem" }}>
              <ShoppingBag size={28} color="#ff6b35" />
              <h3>Your cart is empty</h3>
              <p className="muted">Add dishes from a restaurant to see live pricing and ETA.</p>
              <Link to="/discover" className="btn btn-primary btn-sm" onClick={closeDrawer}>
                Browse Restaurants
              </Link>
            </div>
          ) : (
            <>
              {cart.restaurant && (
                <div>
                  <strong>{cart.restaurant.name}</strong>
                  <p className="muted" style={{ margin: "0.15rem 0 0" }}>
                    {cart.restaurant.cuisine} · {cart.estimatedDeliveryMinutes ?? "—"} min ETA
                  </p>
                </div>
              )}

              <div style={{ display: "grid", gap: "0.75rem" }}>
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
              </div>

              <CartSummary pricing={cart.pricing} />
            </>
          )}
        </div>

        <div className="drawer-footer">
          {cart && cart.items.length > 0 && (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={mutating}
              onClick={() => void clearCart()}
            >
              Clear Cart
            </button>
          )}
          <div style={{ display: "flex", gap: "0.5rem", marginLeft: "auto" }}>
            <Link to="/cart" className="btn btn-secondary" onClick={closeDrawer}>
              Open Full Cart
            </Link>
            {cart && cart.items.length > 0 && cart.validation.isValid && cart.restaurant?.isOpen && (
              <Link to="/checkout" className="btn btn-primary" onClick={closeDrawer}>
                Checkout
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

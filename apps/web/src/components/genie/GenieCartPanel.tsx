import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { formatInrFromPaise, MAX_CART_ITEM_QUANTITY } from "@twiggy-genie/shared";
import { useCart } from "../../context/CartContext";

interface GenieCartPanelProps {
  onReviewOrder: () => void;
  reviewDisabled: boolean;
}

export function GenieCartPanel({ onReviewOrder, reviewDisabled }: GenieCartPanelProps) {
  const { cart, itemCount, mutating, updateQuantity, removeItem, clearCart } = useCart();

  const totalPaise = cart?.pricing.totalAmountPaise ?? 0;
  const budgetPaise = cart?.pricing.effectiveBudgetPaise ?? null;
  const remainingPaise = cart?.pricing.remainingBudgetPaise ?? null;
  const pct =
    budgetPaise && budgetPaise > 0
      ? Math.min(100, Math.round((totalPaise / budgetPaise) * 100))
      : 0;
  const overBudget = remainingPaise !== null && remainingPaise < 0;

  return (
    <aside className="genie-cart-panel" aria-label="Live cart">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ margin: 0, fontSize: "1.05rem", display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
          <ShoppingBag size={16} color="#ff6b35" />
          <span>Your Cart ({itemCount})</span>
        </h2>
        {itemCount > 0 && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={mutating}
            onClick={() => void clearCart()}
            aria-label="Clear cart"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>

      {!cart || cart.items.length === 0 ? (
        <div className="muted" style={{ fontSize: "0.86rem", padding: "1.5rem 0", textAlign: "center" }}>
          Your cart is empty. Ask Genie for dishes or click Add on any recommendation.
        </div>
      ) : (
        <>
          {cart.restaurant && (
            <div style={{ fontSize: "0.84rem" }}>
              <strong>{cart.restaurant.name}</strong>
              <div className="muted">
                {cart.restaurant.cuisine} · {cart.estimatedDeliveryMinutes ?? "-"}m ETA
              </div>
            </div>
          )}

          <div className="genie-cart-items">
            {cart.items.map((item) => (
              <div key={item.id} className="genie-cart-row" data-testid={`genie-cart-item-${item.dishId}`}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: "0.86rem" }}>{item.dishName}</div>
                  <div className="muted" style={{ fontSize: "0.78rem" }}>
                    {formatInrFromPaise(item.unitPricePaise)} each
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                  <div className="qty-control">
                    <button
                      type="button"
                      className="qty-btn"
                      disabled={mutating || item.quantity <= 1}
                      onClick={() => void updateQuantity(item.id, item.quantity - 1)}
                      aria-label={`Decrease quantity of ${item.dishName}`}
                    >
                      <Minus size={12} />
                    </button>
                    <span className="qty-value">{item.quantity}</span>
                    <button
                      type="button"
                      className="qty-btn"
                      disabled={mutating || item.quantity >= MAX_CART_ITEM_QUANTITY}
                      onClick={() => void updateQuantity(item.id, item.quantity + 1)}
                      aria-label={`Increase quantity of ${item.dishName}`}
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                  <button
                    type="button"
                    className="qty-btn"
                    disabled={mutating}
                    onClick={() => void removeItem(item.id)}
                    aria-label={`Remove ${item.dishName}`}
                  >
                    <Trash2 size={13} color="#dc2626" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <dl className="summary-rows">
            <div>
              <dt>Subtotal</dt>
              <dd>{formatInrFromPaise(cart.pricing.subtotalPaise)}</dd>
            </div>
            <div>
              <dt>Delivery</dt>
              <dd>{formatInrFromPaise(cart.pricing.deliveryFeePaise)}</dd>
            </div>
            <div className="summary-total">
              <dt>Total</dt>
              <dd data-testid="genie-cart-total">{formatInrFromPaise(totalPaise)}</dd>
            </div>
          </dl>

          {budgetPaise !== null && (
            <div className="budget-box" style={{ marginTop: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem" }}>
                <span>Budget {formatInrFromPaise(budgetPaise)}</span>
                <span style={{ color: overBudget ? "#dc2626" : "#15803d", fontWeight: 600 }}>
                  {overBudget
                    ? `Over by ${formatInrFromPaise(Math.abs(remainingPaise ?? 0))}`
                    : `${formatInrFromPaise(remainingPaise ?? 0)} left`}
                </span>
              </div>
              <div className="budget-bar-track">
                <div
                  className={`budget-bar-fill ${overBudget ? "over" : ""}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          )}

          <div style={{ display: "grid", gap: "0.5rem" }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={reviewDisabled || mutating}
              onClick={onReviewOrder}
              data-testid="genie-review-order-btn"
            >
              Review Order
            </button>
            <Link to="/checkout" className="btn btn-secondary btn-sm" style={{ textAlign: "center" }}>
              Open Full Checkout
            </Link>
          </div>
        </>
      )}
    </aside>
  );
}

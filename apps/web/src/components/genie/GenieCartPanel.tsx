import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { formatInrFromPaise, MAX_CART_ITEM_QUANTITY } from "@twiggy-genie/shared";
import { useCart } from "../../context/CartContext";
import { FoodImage } from "../ui";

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
        <h2 style={{ margin: 0, fontSize: "1.02rem", display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
          <ShoppingBag size={16} style={{ color: "var(--color-accent-text)" }} aria-hidden="true" />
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
        <div className="genie-cart-empty">
          <div className="genie-cart-empty-icon" aria-hidden="true">
            <ShoppingBag size={26} />
          </div>
          <strong>Your cart is waiting for something delicious.</strong>
          <p className="muted" style={{ fontSize: "0.82rem", margin: 0 }}>
            Ask Genie for recommendations or tap Add on any suggested dish.
          </p>
        </div>
      ) : (
        <>
          {cart.restaurant && (
            <div className="genie-cart-rest">
              <strong>{cart.restaurant.name}</strong>
              <span className="muted" style={{ fontSize: "0.78rem" }}>
                {cart.restaurant.cuisine} · {cart.estimatedDeliveryMinutes ?? "-"}m ETA
              </span>
            </div>
          )}

          <div className="genie-cart-items">
            {cart.items.map((item) => (
              <div key={item.id} className="genie-cart-row" data-testid={`genie-cart-item-${item.dishId}`}>
                <FoodImage
                  dishName={item.dishName}
                  cuisine={cart.restaurant?.cuisine}
                  vegType={item.vegType}
                  jainFriendly={item.jainFriendly}
                  knownAllergens={item.allergens}
                  width={42}
                  height={42}
                  className="genie-cart-item-img"
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: "0.84rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {item.dishName}
                  </div>
                  <div className="muted" style={{ fontSize: "0.76rem" }}>
                    {formatInrFromPaise(item.unitPricePaise)} × {item.quantity} ={" "}
                    <strong>{formatInrFromPaise(item.lineTotalPaise)}</strong>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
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
                    <Trash2 size={13} style={{ color: "var(--color-error)" }} />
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
            {cart.pricing.packagingFeePaise > 0 && (
              <div>
                <dt>Packaging</dt>
                <dd>{formatInrFromPaise(cart.pricing.packagingFeePaise)}</dd>
              </div>
            )}
            {cart.pricing.taxPaise > 0 && (
              <div>
                <dt>Taxes</dt>
                <dd>{formatInrFromPaise(cart.pricing.taxPaise)}</dd>
              </div>
            )}
            <div className="summary-total">
              <dt>Total</dt>
              <dd data-testid="genie-cart-total">{formatInrFromPaise(totalPaise)}</dd>
            </div>
          </dl>

          {budgetPaise !== null && (
            <div className="budget-box" style={{ marginTop: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }}>
                <span>Budget {formatInrFromPaise(budgetPaise)}</span>
                <span
                  style={{
                    color: overBudget ? "var(--color-error)" : "var(--color-success)",
                    fontWeight: 600
                  }}
                >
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

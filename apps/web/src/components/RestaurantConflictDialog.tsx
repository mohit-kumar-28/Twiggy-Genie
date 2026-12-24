import { useCart } from "../context/CartContext";

export function RestaurantConflictDialog() {
  const { conflict, mutating, resolveConflictReplace, dismissConflict } = useCart();

  if (!conflict) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="conflict-title"
    >
      <div className="modal-card">
        <h2 id="conflict-title" style={{ marginTop: 0 }}>
          Replace current cart?
        </h2>
        <p className="muted">
          Your cart already has items from <strong>{conflict.currentRestaurantName}</strong>.
          Adding an item from <strong>{conflict.attemptedRestaurantName}</strong> will replace your
          existing cart.
        </p>
        <div style={{ display: "flex", gap: "0.6rem", justifyContent: "flex-end", marginTop: "1.25rem" }}>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={mutating}
            onClick={dismissConflict}
          >
            Keep Current Cart
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={mutating}
            onClick={() => void resolveConflictReplace()}
          >
            {mutating ? "Replacing..." : "Replace Cart"}
          </button>
        </div>
      </div>
    </div>
  );
}

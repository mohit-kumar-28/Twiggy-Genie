import { Minus, Plus, Trash2 } from "lucide-react";
import { MAX_CART_ITEM_QUANTITY, type CartItemView } from "@twiggy-genie/shared";

interface CartItemRowProps {
  item: CartItemView;
  disabled: boolean;
  onUpdateQuantity: (itemId: string, quantity: number) => void;
  onRemove: (itemId: string) => void;
}

export function CartItemRow({
  item,
  disabled,
  onUpdateQuantity,
  onRemove
}: CartItemRowProps) {
  return (
    <div className="cart-item-row" data-testid={`cart-item-${item.dishId}`}>
      <div style={{ display: "grid", gap: "0.25rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
          <span className={`tag-diet ${item.vegType}`}>{item.vegType.toUpperCase()}</span>
          {item.jainFriendly && <span className="tag-diet jain">Jain</span>}
          <strong>{item.dishName}</strong>
        </div>
        <span className="muted">
          ₹{item.unitPriceRupees} each · Prep {item.prepMinutes}m
        </span>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
        <div className="qty-control">
          <button
            type="button"
            className="qty-btn"
            disabled={disabled || item.quantity <= 1}
            onClick={() => onUpdateQuantity(item.id, item.quantity - 1)}
            aria-label={`Decrease quantity of ${item.dishName}`}
          >
            <Minus size={14} />
          </button>
          <span className="qty-value" aria-label={`Quantity of ${item.dishName}`}>
            {item.quantity}
          </span>
          <button
            type="button"
            className="qty-btn"
            disabled={disabled || item.quantity >= MAX_CART_ITEM_QUANTITY}
            onClick={() => onUpdateQuantity(item.id, item.quantity + 1)}
            aria-label={`Increase quantity of ${item.dishName}`}
          >
            <Plus size={14} />
          </button>
        </div>

        <strong style={{ minWidth: "56px", textAlign: "right" }}>₹{item.lineTotalRupees}</strong>

        <button
          type="button"
          className="btn btn-danger btn-sm"
          disabled={disabled}
          onClick={() => onRemove(item.id)}
          aria-label={`Remove ${item.dishName}`}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

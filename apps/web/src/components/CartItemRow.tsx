import { Minus, Plus, Trash2 } from "lucide-react";
import { MAX_CART_ITEM_QUANTITY, type CartItemView } from "@twiggy-genie/shared";
import { FoodImage } from "./ui";

interface CartItemRowProps {
  item: CartItemView;
  cuisine?: string;
  disabled: boolean;
  onUpdateQuantity: (itemId: string, quantity: number) => void;
  onRemove: (itemId: string) => void;
}

export function CartItemRow({
  item,
  cuisine,
  disabled,
  onUpdateQuantity,
  onRemove
}: CartItemRowProps) {
  const dietLabel = item.vegType === "veg" ? "Veg" : item.vegType === "egg" ? "Egg" : "Non-veg";

  return (
    <div className="cart-item-row" data-testid={`cart-item-${item.dishId}`}>
      <div className="cart-item-main">
        <FoodImage
          dishName={item.dishName}
          cuisine={cuisine}
          vegType={item.vegType}
          jainFriendly={item.jainFriendly}
          knownAllergens={item.knownAllergens}
          width={56}
          height={56}
          className="cart-item-thumb"
        />
        <div style={{ display: "grid", gap: "0.2rem", minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
            <span className={`diet-dot diet-dot-${item.vegType === "veg" ? "veg" : item.vegType === "egg" ? "egg" : "nonveg"}`} aria-label={dietLabel} title={dietLabel} />
            <strong>{item.dishName}</strong>
            {item.jainFriendly && <span className="tag-diet jain">Jain</span>}
          </div>
          <span className="muted" style={{ fontSize: "0.84rem" }}>
            ₹{item.unitPriceRupees.toLocaleString("en-IN")} each · {item.prepMinutes} min preparation
          </span>
        </div>
      </div>

      <div className="cart-item-controls">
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

        <strong className="cart-item-total">₹{item.lineTotalRupees.toLocaleString("en-IN")}</strong>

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

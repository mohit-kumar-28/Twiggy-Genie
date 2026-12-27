import { Clock, Plus, Star } from "lucide-react";
import { useCart } from "../context/CartContext";
import type { DishView } from "../lib/api";
import {
  AllergenBadge,
  DietBadge,
  FoodImage,
  PriceDisplay,
  QuantitySelector,
  SpiceIndicator
} from "./ui";

export function DishCard({
  dish,
  cuisine,
  restaurantName,
  restaurantOpen = true,
  onSelectDetails
}: {
  dish: DishView;
  cuisine?: string;
  restaurantName?: string;
  restaurantOpen?: boolean;
  onSelectDetails?: (dish: DishView) => void;
}) {
  const { cart, addItem, updateQuantity, removeItem, mutating } = useCart();
  const existingItem = cart?.items.find((item) => item.dishId === dish.id);
  const isEligible = dish.eligibility?.eligible ?? true;
  const firstReason = dish.eligibility?.reasons?.[0]?.message;
  const canAdd = isEligible && dish.isAvailable && restaurantOpen;

  return (
    <article className="dish-card-v2" data-testid={`dish-row-${dish.id}`}>
      <div className="dish-card-v2-main">
        <div className="dish-card-v2-header">
          <DietBadge vegType={dish.vegType} jainFriendly={dish.jainFriendly} />
          <span className="rating-pill" aria-label={`Rated ${dish.rating.toFixed(1)}`}>
            <Star size={11} fill="currentColor" aria-hidden="true" />
            <span>{dish.rating.toFixed(1)}</span>
          </span>
        </div>

        <button
          type="button"
          className="dish-card-title-btn"
          onClick={() => onSelectDetails?.(dish)}
        >
          <h3 className="dish-card-v2-title">{dish.name}</h3>
        </button>

        {restaurantName && (
          <p className="muted" style={{ margin: 0, fontSize: "0.8rem" }}>
            {restaurantName}
          </p>
        )}

        <div className="dish-card-v2-price-row">
          <PriceDisplay rupees={dish.price} size="md" emphasis />
          <SpiceIndicator level={dish.spiceLevel} label={dish.spiceLabel} />
          <span
            className="muted"
            style={{ fontSize: "0.78rem", display: "inline-flex", alignItems: "center", gap: "0.2rem" }}
          >
            <Clock size={12} aria-hidden="true" /> {dish.prepTimeMinutes} min preparation
          </span>
        </div>

        <AllergenBadge allergens={dish.allergens} />

        {!isEligible && firstReason && <p className="dish-ineligible-note">{firstReason}</p>}
      </div>

      <div className="dish-card-v2-side">
        <button
          type="button"
          className="dish-card-v2-thumb-btn"
          onClick={() => onSelectDetails?.(dish)}
          aria-label={`View details for ${dish.name}`}
        >
          <FoodImage
            dishName={dish.name}
            category={dish.category}
            cuisine={cuisine}
            vegType={dish.vegType}
            jainFriendly={dish.jainFriendly}
            knownAllergens={dish.allergens}
            width={136}
            height={112}
            className="dish-card-v2-thumb"
          />
        </button>

        <div className="dish-card-v2-action dish-card-v2-action-overlap">
          {existingItem ? (
            <QuantitySelector
              quantity={existingItem.quantity}
              disabled={mutating}
              itemName={dish.name}
              onDecrease={() => {
                if (existingItem.quantity <= 1) {
                  void removeItem(existingItem.id);
                } else {
                  void updateQuantity(existingItem.id, existingItem.quantity - 1);
                }
              }}
              onIncrease={() => void updateQuantity(existingItem.id, existingItem.quantity + 1)}
            />
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm dish-add-pill"
              disabled={mutating || !canAdd}
              onClick={() => void addItem({ dishId: dish.id, quantity: 1 })}
              data-testid={`add-to-cart-${dish.id}`}
            >
              <Plus size={14} aria-hidden="true" />
              <span>
                {!restaurantOpen
                  ? "Closed"
                  : !dish.isAvailable
                    ? "Unavailable"
                    : !isEligible
                      ? "Filtered"
                      : "Add"}
              </span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

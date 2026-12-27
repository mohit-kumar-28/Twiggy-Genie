import { Clock, Flame, Plus, ShieldAlert, Star } from "lucide-react";
import { Link } from "react-router-dom";
import { formatInrFromPaise, type GenieDisplayedDish } from "@twiggy-genie/shared";
import { useCart } from "../../context/CartContext";
import { FoodImage, QuantitySelector } from "../ui";

interface DishRecommendationCardProps {
  dish: GenieDisplayedDish;
  adding: boolean;
  onAdd: (dishId: string) => void;
}

function getDietIndicator(vegType: string, jainFriendly: boolean) {
  if (jainFriendly) return { label: "Jain-friendly", shortLabel: "Jain", className: "diet-dot-veg" };
  if (vegType === "veg") return { label: "Vegetarian", shortLabel: "Veg", className: "diet-dot-veg" };
  if (vegType === "egg" || vegType === "eggetarian") {
    return { label: "Eggetarian", shortLabel: "Egg", className: "diet-dot-egg" };
  }
  return { label: "Non-vegetarian", shortLabel: "Non-Veg", className: "diet-dot-nonveg" };
}

export function DishRecommendationCard({ dish, adding, onAdd }: DishRecommendationCardProps) {
  const { cart, updateQuantity, removeItem, mutating } = useCart();
  const existingItem = cart?.items.find((item) => item.dishId === dish.dish_id);

  const diet = getDietIndicator(dish.veg_type, dish.jain_friendly);
  const isOpen = dish.is_open !== false;
  const isAvailable = dish.is_available !== false;
  const canOrder = dish.can_order_now !== false && isOpen && isAvailable;
  const disabledReason = !isOpen ? "Kitchen closed" : !isAvailable ? "Unavailable" : null;

  return (
    <article
      className={`genie-dish-card ${!canOrder ? "genie-dish-card-disabled" : ""}`}
      data-testid={`genie-dish-${dish.dish_id}`}
    >
      <div className="genie-dish-card-main">
        <FoodImage
          dishName={dish.name}
          cuisine={dish.cuisine}
          vegType={dish.veg_type}
          jainFriendly={dish.jain_friendly}
          width={104}
          height={104}
          className="genie-dish-thumb"
        />

        <div className="genie-dish-body">
          <div className="genie-dish-title-row">
            <span
              className={`diet-dot ${diet.className}`}
              title={diet.label}
              aria-label={diet.label}
            />
            <strong className="genie-dish-title">{dish.name}</strong>
          </div>

          <Link
            to={`/restaurants/${encodeURIComponent(dish.restaurant_id)}`}
            className="genie-dish-restaurant"
          >
            {dish.restaurant_name}
          </Link>

          <div className="genie-dish-meta-row">
            {typeof dish.rating === "number" && (
              <span className="genie-meta-item">
                <Star size={12} fill="currentColor" aria-hidden="true" />
                <span>{dish.rating.toFixed(1)}</span>
              </span>
            )}
            <span className="genie-meta-item">
              <Clock size={12} aria-hidden="true" />
              <span>{dish.estimated_delivery_minutes} min</span>
            </span>
            <span className="genie-meta-item">
              <span>{diet.shortLabel}</span>
            </span>
            <span className="genie-meta-item">
              <Flame size={12} aria-hidden="true" />
              <span>Spice {dish.spice_level}/5</span>
            </span>
          </div>

          {dish.known_allergens.length > 0 && (
            <div className="genie-dish-allergen">
              <ShieldAlert size={12} aria-hidden="true" />
              <span>
                Contains {dish.known_allergens.map((a) => a.replace(/_/g, " ")).join(", ")}
              </span>
            </div>
          )}

          {disabledReason && (
            <div className="genie-dish-unavailable-note" role="status">
              {disabledReason} — see similar open kitchens in Discover
            </div>
          )}

          <div className="genie-dish-foot">
            <div className="genie-dish-price-group">
              <strong className="genie-dish-price">{formatInrFromPaise(dish.price_paise)}</strong>
              <Link
                to={`/restaurants/${encodeURIComponent(dish.restaurant_id)}`}
                className="genie-dish-menu-link"
              >
                View menu
              </Link>
            </div>

            {existingItem ? (
              <QuantitySelector
                quantity={existingItem.quantity}
                disabled={mutating || !canOrder}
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
                className="btn btn-primary btn-sm"
                disabled={adding || !canOrder}
                onClick={() => onAdd(dish.dish_id)}
                data-testid={`genie-add-${dish.dish_id}`}
              >
                <Plus size={14} aria-hidden="true" />
                <span>{adding ? "Adding…" : disabledReason ?? "Add"}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

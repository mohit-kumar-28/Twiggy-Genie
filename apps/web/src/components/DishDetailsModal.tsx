import { useEffect, useState } from "react";
import { Clock, Plus, ShieldAlert, Star } from "lucide-react";
import { useCart } from "../context/CartContext";
import type { DishView } from "../lib/api";
import {
  DietBadge,
  FoodImage,
  Modal,
  PriceDisplay,
  QuantitySelector,
  SpiceIndicator
} from "./ui";

export function DishDetailsModal({
  dish,
  cuisine,
  restaurantName,
  restaurantOpen = true,
  onClose
}: {
  dish: DishView | null;
  cuisine?: string;
  restaurantName?: string;
  restaurantOpen?: boolean;
  onClose: () => void;
}) {
  const { addItem, mutating } = useCart();
  const [qty, setQty] = useState(1);

  useEffect(() => {
    setQty(1);
  }, [dish?.id]);

  if (!dish) return null;

  const isEligible = dish.eligibility?.eligible ?? true;
  const firstReason = dish.eligibility?.reasons?.[0]?.message;
  const canOrder = isEligible && dish.isAvailable && restaurantOpen;
  const totalRupees = dish.price * qty;

  const handleAdd = async () => {
    const ok = await addItem({ dishId: dish.id, quantity: qty });
    if (ok) onClose();
  };

  return (
    <Modal
      open={Boolean(dish)}
      onClose={onClose}
      title={dish.name}
      subtitle={restaurantName ? `${restaurantName}${cuisine ? ` · ${cuisine}` : ""}` : cuisine}
      testId="dish-details-modal"
      footer={
        <>
          <QuantitySelector
            quantity={qty}
            minZeroRemoves={false}
            disabled={mutating || !canOrder}
            itemName={dish.name}
            onDecrease={() => setQty((q) => Math.max(1, q - 1))}
            onIncrease={() => setQty((q) => Math.min(20, q + 1))}
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={mutating || !canOrder}
            onClick={() => void handleAdd()}
            data-testid="modal-add-to-cart"
          >
            <Plus size={15} aria-hidden="true" />
            <span>Add ₹{totalRupees.toLocaleString("en-IN")}</span>
          </button>
        </>
      }
    >
      <div className="dish-modal-body">
        <div className="dish-modal-img-wrap">
          <FoodImage
            dishName={dish.name}
            category={dish.category}
            cuisine={cuisine}
            vegType={dish.vegType}
            jainFriendly={dish.jainFriendly}
            width={500}
            height={260}
            className="dish-modal-img"
            loading="eager"
          />
          <span className="dish-modal-img-caption">Representative serving illustration</span>
        </div>

        <div className="dish-modal-meta-row">
          <DietBadge vegType={dish.vegType} jainFriendly={dish.jainFriendly} />
          <PriceDisplay rupees={dish.price} size="lg" emphasis />
        </div>

        <div className="dish-modal-stats">
          <span className="tag-soft">
            <Star size={13} fill="currentColor" style={{ verticalAlign: "text-bottom" }} /> {dish.rating.toFixed(1)}
          </span>
          <span className="tag-soft">
            <Clock size={13} style={{ verticalAlign: "text-bottom" }} /> Prep {dish.prepTimeMinutes}m · ETA{" "}
            {dish.estimatedDeliveryMinutes}m
          </span>
          <SpiceIndicator level={dish.spiceLevel} />
        </div>

        <div className="dish-modal-allergens">
          <ShieldAlert size={16} aria-hidden="true" />
          <span>
            {dish.allergens.length > 0
              ? `Tagged allergens: ${dish.allergens.map((a) => a.replace(/_/g, " ")).join(", ")}.`
              : "No listed dataset allergens tagged for this item."}
          </span>
        </div>

        {!canOrder && (
          <div className="alert alert-warning">
            {!restaurantOpen
              ? "This kitchen is currently closed for immediate orders."
              : !dish.isAvailable
                ? "This dish is currently unavailable."
                : firstReason ?? "Filtered by your saved safety preferences."}
          </div>
        )}
      </div>
    </Modal>
  );
}

import { Clock, Flame, Plus, ShieldAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { paiseToRupees, type GenieDisplayedDish } from "@twiggy-genie/shared";

interface DishRecommendationCardProps {
  dish: GenieDisplayedDish;
  adding: boolean;
  onAdd: (dishId: string) => void;
}

export function DishRecommendationCard({ dish, adding, onAdd }: DishRecommendationCardProps) {
  const priceRupees = paiseToRupees(dish.price_paise);

  return (
    <article className="genie-dish-card" data-testid={`genie-dish-${dish.dish_id}`}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.5rem" }}>
        <div>
          <strong style={{ fontSize: "0.95rem" }}>{dish.name}</strong>
          <div className="muted" style={{ fontSize: "0.8rem" }}>
            <Link to={`/restaurants/${encodeURIComponent(dish.restaurant_id)}`}>
              {dish.restaurant_name}
            </Link>
          </div>
        </div>
        <strong style={{ color: "#ff6b35", fontSize: "0.98rem" }}>₹{priceRupees}</strong>
      </div>

      <div className="chip-group" style={{ gap: "0.35rem" }}>
        <span className="tag-soft" style={{ fontSize: "0.74rem" }}>{dish.veg_type}</span>
        {dish.jain_friendly && (
          <span className="tag-soft" style={{ fontSize: "0.74rem" }}>Jain</span>
        )}
        <span className="tag-soft" style={{ fontSize: "0.74rem" }}>
          <Flame size={11} style={{ verticalAlign: "middle" }} /> Spice {dish.spice_level}/5
        </span>
        <span className="tag-soft" style={{ fontSize: "0.74rem" }}>
          <Clock size={11} style={{ verticalAlign: "middle" }} /> {dish.estimated_delivery_minutes}m
        </span>
      </div>

      {dish.known_allergens.length > 0 && (
        <div className="muted" style={{ fontSize: "0.75rem", display: "flex", alignItems: "center", gap: "0.25rem" }}>
          <ShieldAlert size={12} /> Contains: {dish.known_allergens.join(", ")}
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "auto", paddingTop: "0.25rem" }}>
        <Link
          to={`/restaurants/${encodeURIComponent(dish.restaurant_id)}`}
          className="muted"
          style={{ fontSize: "0.78rem" }}
        >
          View Menu
        </Link>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={adding}
          onClick={() => onAdd(dish.dish_id)}
          data-testid={`genie-add-${dish.dish_id}`}
        >
          <Plus size={14} />
          <span>{adding ? "Adding..." : "Add"}</span>
        </button>
      </div>
    </article>
  );
}

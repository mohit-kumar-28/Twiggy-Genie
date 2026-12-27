import { Link } from "react-router-dom";
import { Clock, Heart, MapPin, Star } from "lucide-react";
import type { RestaurantSummaryView } from "../lib/api";
import { FoodImage } from "./ui";

export function RestaurantCard({
  restaurant,
  isFavorite,
  onToggleFavorite
}: {
  restaurant: RestaurantSummaryView;
  isFavorite?: boolean;
  onToggleFavorite?: (restaurantId: string) => void;
}) {
  return (
    <article className="restaurant-card" data-testid={`restaurant-card-${restaurant.id}`}>
      <div className="restaurant-card-media">
        <Link
          to={`/restaurants/${encodeURIComponent(restaurant.id)}`}
          className="restaurant-card-media-link"
          tabIndex={-1}
          aria-hidden="true"
        >
          <FoodImage
            cuisine={restaurant.cuisine}
            dishName={restaurant.cuisine}
            vegType={restaurant.availableDietaryCategories.includes("veg") && !restaurant.availableDietaryCategories.includes("nonveg") ? "veg" : "nonveg"}
            width={400}
            height={220}
            alt={`Representative ${restaurant.cuisine} food for ${restaurant.name}`}
          />
        </Link>

        <span className={`status-pill ${restaurant.isOpen ? "open" : "closed"}`}>
          {restaurant.isOpen
            ? "Open Now"
            : restaurant.nextOpeningTime
              ? `Closed · Opens ${restaurant.nextOpeningTime}`
              : "Closed"}
        </span>

        {onToggleFavorite && (
          <button
            type="button"
            className={`fav-overlay-btn ${isFavorite ? "active" : ""}`}
            aria-label={isFavorite ? `Remove ${restaurant.name} from favorites` : `Save ${restaurant.name} to favorites`}
            aria-pressed={Boolean(isFavorite)}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleFavorite(restaurant.id);
            }}
          >
            <Heart size={15} fill={isFavorite ? "currentColor" : "none"} />
          </button>
        )}
      </div>

      <Link
        to={`/restaurants/${encodeURIComponent(restaurant.id)}`}
        className="restaurant-card-body"
      >
        <div className="restaurant-card-top">
          <h3 className="restaurant-title">{restaurant.name}</h3>
          <span className="rating-pill" aria-label={`Rated ${restaurant.rating.toFixed(1)}`}>
            <Star size={12} fill="currentColor" aria-hidden="true" />
            <span>{restaurant.rating.toFixed(1)}</span>
          </span>
        </div>

        <p className="muted restaurant-subline">
          {restaurant.cuisine} · {restaurant.city}
        </p>

        <div className="restaurant-meta">
          <span>
            <Clock size={13} aria-hidden="true" /> {restaurant.estimatedDeliveryMinutes} min
          </span>
          <span>
            <MapPin size={13} aria-hidden="true" /> {restaurant.distanceKm.toFixed(1)} km
          </span>
          {restaurant.minimumPrice !== null && (
            <span>From ₹{restaurant.minimumPrice}</span>
          )}
        </div>

        <div className="restaurant-tags">
          <span className="tag-soft">{restaurant.matchingDishCount} matching dishes</span>
          {restaurant.availableDietaryCategories.includes("jain") && (
            <span className="tag-diet jain">Jain</span>
          )}
          {restaurant.availableDietaryCategories.includes("veg") && (
            <span className="tag-diet veg">Veg</span>
          )}
        </div>
      </Link>
    </article>
  );
}

import { Link } from "react-router-dom";
import { Clock, MapPin, Star } from "lucide-react";
import type { RestaurantSummaryView } from "../lib/api";
import { getCuisineImageDataUri } from "../lib/cuisineVisuals";

export function RestaurantCard({ restaurant }: { restaurant: RestaurantSummaryView }) {
  return (
    <Link
      to={`/restaurants/${encodeURIComponent(restaurant.id)}`}
      className="restaurant-card"
      data-testid={`restaurant-card-${restaurant.id}`}
    >
      <div className="restaurant-card-media">
        <img
          src={getCuisineImageDataUri(restaurant.cuisine)}
          alt={`${restaurant.cuisine} cuisine at ${restaurant.name}`}
          loading="lazy"
        />
        <span className={`status-pill ${restaurant.isOpen ? "open" : "closed"}`}>
          {restaurant.isOpen
            ? "Open Now"
            : restaurant.nextOpeningTime
              ? `Opens ${restaurant.nextOpeningTime}`
              : "Closed"}
        </span>
      </div>

      <div className="restaurant-card-body">
        <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
          <h3 className="restaurant-title">{restaurant.name}</h3>
          <span className="rating-pill">
            <Star size={13} fill="currentColor" />
            <span>{restaurant.rating.toFixed(1)}</span>
          </span>
        </div>

        <p className="muted" style={{ margin: "0.15rem 0 0.55rem" }}>
          {restaurant.cuisine} · {restaurant.city}
        </p>

        <div className="restaurant-meta">
          <span>
            <Clock size={14} /> {restaurant.estimatedDeliveryMinutes} min
          </span>
          <span>
            <MapPin size={14} /> {restaurant.distanceKm.toFixed(1)} km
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
      </div>
    </Link>
  );
}

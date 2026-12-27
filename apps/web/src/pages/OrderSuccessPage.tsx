import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CheckCircle2, Clock, MapPin } from "lucide-react";
import { formatInrFromPaise, type OrderDetailView } from "@twiggy-genie/shared";
import { ErrorState, FoodImage, Skeleton } from "../components/ui";
import { ApiClientError, ordersApi } from "../lib/api";

export function OrderSuccessPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const [order, setOrder] = useState<OrderDetailView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!orderId) return;
    setLoading(true);
    ordersApi
      .getById(orderId)
      .then((res) => setOrder(res.order))
      .catch((err) =>
        setError(err instanceof ApiClientError ? err.message : "Failed to load order.")
      )
      .finally(() => setLoading(false));
  }, [orderId]);

  if (loading) {
    return (
      <div className="narrow card" style={{ display: "grid", gap: "0.75rem" }}>
        <Skeleton height={44} width="60%" />
        <Skeleton height={90} />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="narrow" style={{ display: "grid", gap: "1rem" }}>
        <ErrorState message={error ?? "Order not found."} />
        <Link to="/orders" className="btn btn-secondary btn-sm" style={{ width: "fit-content" }}>
          Go to Orders
        </Link>
      </div>
    );
  }

  return (
    <div className="narrow card success-celebration-card" style={{ display: "grid", gap: "1.15rem" }}>
      <div className="success-head">
        <div className="success-icon-ring" aria-hidden="true">
          <CheckCircle2 size={30} />
        </div>
        <div>
          <h1 style={{ margin: 0, fontSize: "1.55rem" }}>Order Placed!</h1>
          <p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.9rem" }}>
            Reference <code>{order.orderId}</code> · Status: <strong>{order.status}</strong>
          </p>
        </div>
      </div>

      <div className="cart-rest-banner" style={{ padding: "0.75rem", background: "var(--color-bg-secondary)", borderRadius: "var(--radius-md)" }}>
        <FoodImage cuisine={order.restaurant.cuisine} dishName={order.restaurant.cuisine} width={60} height={60} className="cart-rest-thumb" />
        <div>
          <strong style={{ fontSize: "1.05rem" }}>{order.restaurant.name}</strong>
          <p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.86rem" }}>
            <Clock size={13} style={{ verticalAlign: "middle" }} /> Estimated arrival in{" "}
            {order.estimatedDeliveryMinutes} minutes ·{" "}
            <MapPin size={13} style={{ verticalAlign: "middle" }} /> {order.deliveryAddress.city}
          </p>
        </div>
      </div>

      <div style={{ display: "grid", gap: "0.45rem", borderTop: "1px solid var(--border)", paddingTop: "0.85rem" }}>
        {order.items.map((item) => (
          <div key={item.id} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.92rem" }}>
            <span>
              {item.quantity} × {item.name}
            </span>
            <strong>{formatInrFromPaise(item.lineTotalPaise)}</strong>
          </div>
        ))}
        <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid var(--border)", paddingTop: "0.6rem", marginTop: "0.25rem", fontSize: "1rem" }}>
          <strong>Simulated Order Total</strong>
          <strong>{formatInrFromPaise(order.pricing.totalAmountPaise)}</strong>
        </div>
      </div>

      <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap" }}>
        <Link to={`/orders/${encodeURIComponent(order.orderId)}/track`} className="btn btn-primary">
          Track Live Order
        </Link>
        <Link to={`/orders/${encodeURIComponent(order.orderId)}`} className="btn btn-secondary">
          View Order Details
        </Link>
        <Link to="/discover" className="btn btn-secondary">
          Continue Exploring
        </Link>
      </div>
    </div>
  );
}

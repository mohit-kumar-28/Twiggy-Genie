import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CheckCircle2, Clock } from "lucide-react";
import { formatInrFromPaise, type OrderDetailView } from "@twiggy-genie/shared";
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
      <div className="narrow">
        <div className="skeleton-card" style={{ height: "220px" }} aria-hidden="true" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="narrow card">
        <div className="alert alert-error" role="alert">
          {error ?? "Order not found."}
        </div>
        <Link to="/orders" className="btn btn-secondary btn-sm" style={{ marginTop: "1rem" }}>
          Go to Orders
        </Link>
      </div>
    );
  }

  return (
    <div className="narrow card" style={{ display: "grid", gap: "1rem" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
        <CheckCircle2 size={28} color="#16a34a" />
        <div>
          <h1 style={{ margin: 0, fontSize: "1.45rem" }}>Order Placed!</h1>
          <p className="muted" style={{ margin: 0 }}>
            Order #{order.orderId} · Status: <strong>{order.status}</strong>
          </p>
        </div>
      </div>

      <div>
        <strong>{order.restaurant.name}</strong>
        <p className="muted" style={{ margin: "0.2rem 0 0" }}>
          <Clock size={14} style={{ verticalAlign: "middle" }} /> Estimated delivery in{" "}
          {order.estimatedDeliveryMinutes} minutes
        </p>
      </div>

      <div style={{ display: "grid", gap: "0.4rem", borderTop: "1px solid var(--border)", paddingTop: "0.75rem" }}>
        {order.items.map((item) => (
          <div key={item.id} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.92rem" }}>
            <span>
              {item.quantity}x {item.name}
            </span>
            <strong>{formatInrFromPaise(item.lineTotalPaise)}</strong>
          </div>
        ))}
        <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid var(--border)", paddingTop: "0.5rem", marginTop: "0.25rem" }}>
          <strong>Total Paid</strong>
          <strong>{formatInrFromPaise(order.pricing.totalAmountPaise)}</strong>
        </div>
      </div>

      <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
        <Link to={`/orders/${encodeURIComponent(order.orderId)}/track`} className="btn btn-primary">
          Track My Order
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

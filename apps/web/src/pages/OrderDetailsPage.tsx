import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Clock, MapPin } from "lucide-react";
import { formatInrFromPaise, type OrderDetailView } from "@twiggy-genie/shared";
import { ApiClientError, ordersApi } from "../lib/api";

export function OrderDetailsPage() {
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
        setError(err instanceof ApiClientError ? err.message : "Failed to load order details.")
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
          Back to Orders
        </Link>
      </div>
    );
  }

  return (
    <div className="narrow" style={{ display: "grid", gap: "1.25rem" }}>
      <Link to="/orders" className="muted" style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem" }}>
        <ArrowLeft size={14} /> Back to Order History
      </Link>

      <section className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
          <div>
            <h1 style={{ margin: 0, fontSize: "1.4rem" }}>Order #{order.orderId}</h1>
            <p className="muted" style={{ margin: "0.2rem 0 0" }}>
              Placed {new Date(order.placedAt).toLocaleString()}
            </p>
          </div>
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
            <span className={order.status === "CANCELLED" ? "badge-revoked" : "badge-default"}>
              {order.status}
            </span>
            {order.status !== "DELIVERED" && order.status !== "CANCELLED" && (
              <Link to={`/orders/${encodeURIComponent(order.orderId)}/track`} className="btn btn-primary btn-sm">
                Track Order
              </Link>
            )}
          </div>
        </div>
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>{order.restaurant.name}</h2>
        <p className="muted" style={{ margin: "0.2rem 0" }}>
          <MapPin size={14} style={{ verticalAlign: "middle" }} /> {order.deliveryAddress.label}
          {order.deliveryAddress.addressLine ? ` — ${order.deliveryAddress.addressLine}` : ""} (
          {order.deliveryAddress.city})
        </p>
        <p className="muted" style={{ margin: 0 }}>
          <Clock size={14} style={{ verticalAlign: "middle" }} /> Estimated delivery:{" "}
          {order.estimatedDeliveryMinutes} min
        </p>
      </section>

      <section className="card" style={{ display: "grid", gap: "0.65rem" }}>
        <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Items &amp; Pricing</h2>
        {order.items.map((item) => (
          <div key={item.id} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.92rem" }}>
            <span>
              {item.quantity}x <strong>{item.name}</strong> ({item.vegType})
            </span>
            <strong>{formatInrFromPaise(item.lineTotalPaise)}</strong>
          </div>
        ))}
        <dl className="summary-rows" style={{ borderTop: "1px solid var(--border)", paddingTop: "0.65rem" }}>
          <div>
            <dt>Subtotal</dt>
            <dd>{formatInrFromPaise(order.pricing.subtotalPaise)}</dd>
          </div>
          <div className="summary-total">
            <dt>Total</dt>
            <dd>{formatInrFromPaise(order.pricing.totalAmountPaise)}</dd>
          </div>
        </dl>
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>Status History</h2>
        <ul style={{ margin: 0, paddingLeft: "1.2rem", display: "grid", gap: "0.4rem" }}>
          {order.statusHistory.map((h) => (
            <li key={h.id}>
              <strong>{h.status}</strong> — {new Date(h.timestamp).toLocaleString()}
              {h.notes ? ` (${h.notes})` : ""}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

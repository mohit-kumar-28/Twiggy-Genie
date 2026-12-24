import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Receipt } from "lucide-react";
import { formatInrFromPaise } from "@twiggy-genie/shared";
import { CancelOrderDialog } from "../components/CancelOrderDialog";
import { ApiClientError, trackingApi, type ActiveOrderSummary } from "../lib/api";

type OrderScope = "all" | "active" | "delivered" | "cancelled";

export function OrdersPage() {
  const [scope, setScope] = useState<OrderScope>("all");
  const [orders, setOrders] = useState<ActiveOrderSummary[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<ActiveOrderSummary | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadOrders = useCallback(() => {
    setLoading(true);
    trackingApi
      .listWithScope({ scope, page, limit: 10 })
      .then((res) => {
        setOrders(res.orders);
        setTotalPages(res.pagination.totalPages);
        setError(null);
      })
      .catch((err) =>
        setError(err instanceof ApiClientError ? err.message : "Failed to load orders.")
      )
      .finally(() => setLoading(false));
  }, [scope, page]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleCancelConfirm = async (reason: string) => {
    if (!cancelTarget || cancelling) return;
    setCancelling(true);
    try {
      await trackingApi.cancel(cancelTarget.orderId, reason);
      setCancelTarget(null);
      loadOrders();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to cancel order.");
      setCancelTarget(null);
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="narrow" style={{ display: "grid", gap: "1.25rem" }}>
      <h1 style={{ margin: 0, fontSize: "1.55rem" }}>Order History</h1>

      <div className="chip-group" role="tablist" aria-label="Order filters">
        {(
          [
            { key: "all", label: "All Orders" },
            { key: "active", label: "Active" },
            { key: "delivered", label: "Delivered" },
            { key: "cancelled", label: "Cancelled" }
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={scope === tab.key}
            className={`chip ${scope === tab.key ? "selected" : ""}`}
            onClick={() => {
              setScope(tab.key);
              setPage(1);
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="skeleton-card" style={{ height: "160px" }} aria-hidden="true" />
      ) : orders.length === 0 ? (
        <div className="card" style={{ textAlign: "center", padding: "2rem 1.5rem" }}>
          <Receipt size={30} color="#ff6b35" />
          <h2>You haven&apos;t placed any orders yet.</h2>
          <Link to="/discover" className="btn btn-primary btn-sm">
            Explore Restaurants
          </Link>
        </div>
      ) : (
        <div className="card-list">
          {orders.map((order) => {
            const isActive =
              order.status !== "DELIVERED" && order.status !== "CANCELLED";
            return (
              <article key={order.orderId} className="card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.75rem", flexWrap: "wrap" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <strong>{order.restaurant.name}</strong>
                      <span
                        className={
                          order.status === "CANCELLED" ? "badge-revoked" : "badge-default"
                        }
                      >
                        {order.status}
                      </span>
                    </div>
                    <p className="muted" style={{ margin: "0.25rem 0" }}>
                      {order.itemSummary}
                    </p>
                    <p className="muted" style={{ margin: 0, fontSize: "0.82rem" }}>
                      {new Date(order.placedAt).toLocaleString()} · ETA {order.estimatedDeliveryMinutes} min
                    </p>
                  </div>

                  <div style={{ display: "grid", gap: "0.45rem", justifyItems: "end" }}>
                    <strong>{formatInrFromPaise(order.pricing.totalAmountPaise)}</strong>
                    <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                      {isActive && (
                        <Link
                          to={`/orders/${encodeURIComponent(order.orderId)}/track`}
                          className="btn btn-primary btn-sm"
                        >
                          Track Order
                        </Link>
                      )}
                      {order.canCancel && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => setCancelTarget(order)}
                        >
                          Cancel
                        </button>
                      )}
                      <Link
                        to={`/orders/${encodeURIComponent(order.orderId)}`}
                        className="btn btn-secondary btn-sm"
                      >
                        View Details
                      </Link>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div style={{ display: "flex", gap: "0.6rem", justifyContent: "center" }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </button>
          <span className="muted" style={{ alignSelf: "center" }}>
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      )}

      <CancelOrderDialog
        open={cancelTarget !== null}
        orderId={cancelTarget?.orderId ?? ""}
        restaurantName={cancelTarget?.restaurant.name ?? ""}
        status={cancelTarget?.status ?? ""}
        totalFormatted={
          cancelTarget ? formatInrFromPaise(cancelTarget.pricing.totalAmountPaise) : ""
        }
        submitting={cancelling}
        onClose={() => setCancelTarget(null)}
        onConfirm={(reason) => void handleCancelConfirm(reason)}
      />
    </div>
  );
}

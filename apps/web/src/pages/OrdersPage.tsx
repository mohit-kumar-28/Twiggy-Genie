import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Clock, Receipt } from "lucide-react";
import { formatInrFromPaise } from "@twiggy-genie/shared";
import { CancelOrderDialog } from "../components/CancelOrderDialog";
import { Badge, EmptyState, ErrorState, FoodImage, Skeleton, Tabs } from "../components/ui";
import { ApiClientError, trackingApi, type ActiveOrderSummary } from "../lib/api";

type OrderScope = "all" | "active" | "delivered" | "cancelled";

function statusTone(status: string) {
  if (status === "DELIVERED") return "success" as const;
  if (status === "CANCELLED") return "error" as const;
  if (status === "OUT_FOR_DELIVERY" || status === "PREPARING") return "warning" as const;
  return "primary" as const;
}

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
      <div className="section-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "clamp(1.4rem, 2.5vw, 1.8rem)" }}>Order History</h1>
          <p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.88rem" }}>
            Track active orders, review details, or inspect previous deliveries.
          </p>
        </div>
      </div>

      <Tabs
        ariaLabel="Order filters"
        value={scope}
        onChange={(next) => {
          setScope(next);
          setPage(1);
        }}
        tabs={[
          { value: "all", label: "All Orders" },
          { value: "active", label: "Active" },
          { value: "delivered", label: "Delivered" },
          { value: "cancelled", label: "Cancelled" }
        ]}
      />

      {error && <ErrorState message={error} onRetry={loadOrders} />}

      {loading ? (
        <div className="card-list">
          {[1, 2, 3].map((n) => (
            <div key={n} className="card" style={{ display: "grid", gap: "0.6rem" }}>
              <Skeleton height={22} width="45%" />
              <Skeleton height={16} width="70%" />
            </div>
          ))}
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          icon={<Receipt size={28} />}
          title="You haven't placed any orders yet."
          description="Explore restaurants in your city or chat with Genie to place a simulated order."
          action={
            <Link to="/discover" className="btn btn-primary btn-sm">
              Explore Restaurants
            </Link>
          }
        />
      ) : (
        <div className="card-list">
          {orders.map((order) => {
            const isActive =
              order.status !== "DELIVERED" && order.status !== "CANCELLED";
            return (
              <article key={order.orderId} className="card order-history-card">
                <div className="order-history-left">
                  <FoodImage
                    cuisine={order.restaurant.cuisine}
                    dishName={order.restaurant.cuisine}
                    width={58}
                    height={58}
                    className="cart-rest-thumb"
                  />
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                      <strong>{order.restaurant.name}</strong>
                      <Badge tone={statusTone(order.status)}>
                        {order.status.replace(/_/g, " ")}
                      </Badge>
                    </div>
                    <p className="muted" style={{ margin: "0.25rem 0", fontSize: "0.88rem" }}>
                      {order.itemSummary}
                    </p>
                    <p className="muted" style={{ margin: 0, fontSize: "0.8rem" }}>
                      {new Date(order.placedAt).toLocaleString()} ·{" "}
                      <Clock size={12} style={{ verticalAlign: "middle" }} /> ETA{" "}
                      {order.estimatedDeliveryMinutes} min
                    </p>
                  </div>
                </div>

                <div className="order-history-right">
                  <strong style={{ fontSize: "1.02rem" }}>
                    {formatInrFromPaise(order.pricing.totalAmountPaise)}
                  </strong>
                  <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", justifyContent: "flex-end" }}>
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
              </article>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="pagination-row">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </button>
          <span className="muted" style={{ fontSize: "0.86rem" }}>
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

import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Clock, Radio, XCircle } from "lucide-react";
import { formatInrFromPaise, type OrderDetailView, type OrderStatusType } from "@twiggy-genie/shared";
import { CancelOrderDialog } from "../components/CancelOrderDialog";
import { DeliveryVisual } from "../components/DeliveryVisual";
import { Badge, ErrorState, Skeleton } from "../components/ui";
import { useOrderTracking } from "../hooks/useOrderTracking";
import { ApiClientError, ordersApi, trackingApi } from "../lib/api";

const STAGES: Array<{ status: OrderStatusType; label: string }> = [
  { status: "PLACED", label: "Order Placed" },
  { status: "ACCEPTED", label: "Restaurant Accepted" },
  { status: "PREPARING", label: "Preparing Your Food" },
  { status: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
  { status: "DELIVERED", label: "Delivered" }
];

const STATUS_HEADLINE: Record<OrderStatusType, string> = {
  PLACED: "Your order has been placed",
  ACCEPTED: "Restaurant accepted your order",
  PREPARING: "Your food is being prepared",
  OUT_FOR_DELIVERY: "Your order is on the way",
  DELIVERED: "Delivered successfully",
  CANCELLED: "Your order has been cancelled"
};

const NEXT_STAGE_LABEL: Record<OrderStatusType, string | null> = {
  PLACED: "Waiting for kitchen confirmation",
  ACCEPTED: "Kitchen will start cooking next",
  PREPARING: "Courier pickup next",
  OUT_FOR_DELIVERY: "Arriving shortly",
  DELIVERED: null,
  CANCELLED: null
};

function formatSeconds(sec: number): string {
  const safe = Math.max(0, sec);
  const m = String(Math.floor(safe / 60)).padStart(2, "0");
  const s = String(safe % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export function OrderTrackingPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { tracking, loading, error, connectionState, refresh, applyImmediateUpdate } =
    useOrderTracking(orderId);

  const [orderDetail, setOrderDetail] = useState<OrderDetailView | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  useEffect(() => {
    if (!orderId) return;
    ordersApi
      .getById(orderId)
      .then((res) => setOrderDetail(res.order))
      .catch(() => {});
  }, [orderId, tracking?.status]);

  useEffect(() => {
    if (!tracking) return;
    setRemainingSec(tracking.remainingSeconds);
    if (tracking.isTerminal) return;

    const timer = setInterval(() => {
      setRemainingSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [tracking]);

  const handleConfirmCancel = async (reason: string) => {
    if (!orderId || cancelling) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const updated = await trackingApi.cancel(orderId, reason);
      applyImmediateUpdate(updated);
      setCancelOpen(false);
    } catch (err) {
      setCancelError(err instanceof ApiClientError ? err.message : "Failed to cancel order.");
      setCancelOpen(false);
      await refresh();
    } finally {
      setCancelling(false);
    }
  };

  if (loading && !tracking) {
    return (
      <div className="narrow card" style={{ display: "grid", gap: "0.75rem" }}>
        <Skeleton height={28} width="50%" />
        <Skeleton height={120} />
      </div>
    );
  }

  if (error || !tracking) {
    return (
      <div className="narrow" style={{ display: "grid", gap: "1rem" }}>
        <ErrorState message={error ?? "Order not found."} onRetry={() => void refresh()} />
        <Link to="/orders" className="btn btn-secondary btn-sm" style={{ width: "fit-content" }}>
          Back to Orders
        </Link>
      </div>
    );
  }

  const stageTimestampMap = new Map(tracking.timeline.map((t) => [t.status, t.timestamp]));

  return (
    <div className="narrow" style={{ display: "grid", gap: "1.25rem" }}>
      <div className="profile-header" style={{ marginBottom: 0 }}>
        <div>
          <Link to="/orders" className="muted" style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem", fontSize: "0.88rem" }}>
            <ArrowLeft size={14} /> Back to Orders
          </Link>
          <h1 style={{ margin: "0.25rem 0 0", fontSize: "clamp(1.35rem, 2.5vw, 1.75rem)" }}>
            {tracking.restaurant.name}
          </h1>
          <p className="muted" style={{ margin: 0, fontSize: "0.86rem" }}>
            Order <code>#{tracking.orderId}</code>
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <Badge
            tone={tracking.status === "DELIVERED" ? "success" : tracking.status === "CANCELLED" ? "error" : "primary"}
          >
            <span data-testid="tracking-status-badge">{tracking.status}</span>
          </Badge>
          <span className="tag-soft" data-testid="sse-connection-badge">
            <Radio size={12} style={{ verticalAlign: "middle" }} /> {connectionState}
          </span>
        </div>
      </div>

      {cancelError && (
        <div className="alert alert-error" role="alert">
          {cancelError}
        </div>
      )}

      <section className="card" style={{ display: "grid", gap: "0.95rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: "1.2rem" }} data-testid="tracking-headline">
              {STATUS_HEADLINE[tracking.status]}
            </h2>
            {NEXT_STAGE_LABEL[tracking.status] && (
              <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.86rem" }}>
                Next: {NEXT_STAGE_LABEL[tracking.status]}
              </p>
            )}
            {tracking.status === "CANCELLED" && tracking.orderCancellationReason && (
              <p className="muted" style={{ margin: "0.25rem 0 0" }}>
                Reason: {tracking.orderCancellationReason}
              </p>
            )}
          </div>

          {!tracking.isTerminal && (
            <div className="tracking-timer-box">
              <div className="tracking-timer-row">
                <span className="muted" style={{ fontSize: "0.76rem" }}>Simulated countdown</span>
                <strong style={{ fontSize: "1.35rem", color: "var(--color-accent-text)" }} data-testid="tracking-countdown">
                  {formatSeconds(remainingSec)}
                </strong>
              </div>
              <div className="muted" style={{ fontSize: "0.76rem" }}>
                <Clock size={11} style={{ verticalAlign: "middle" }} /> Standard estimate: {tracking.estimatedDeliveryMinutes} min ({tracking.simulationMode} simulation)
              </div>
            </div>
          )}
        </div>

        <DeliveryVisual
          status={tracking.status}
          progressPercentage={tracking.progressPercentage}
        />
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>Order Timeline</h2>
        <ol className="timeline-list" data-testid="tracking-timeline">
          {STAGES.map((stage) => {
            const ts = stageTimestampMap.get(stage.status);
            const isCurrent = tracking.status === stage.status;
            const isDone = Boolean(ts);
            return (
              <li
                key={stage.status}
                className={`timeline-step ${isDone ? "done" : ""} ${isCurrent ? "current" : ""}`}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
                  {isDone ? (
                    <CheckCircle2 size={16} style={{ color: "var(--color-success)" }} />
                  ) : (
                    <span className="timeline-dot" aria-hidden="true" />
                  )}
                  <strong>{stage.label}</strong>
                </div>
                <span className="muted" style={{ fontSize: "0.82rem" }}>
                  {ts ? new Date(ts).toLocaleTimeString() : "Pending"}
                </span>
              </li>
            );
          })}
          {tracking.status === "CANCELLED" && (
            <li className="timeline-step current">
              <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
                <XCircle size={16} style={{ color: "var(--color-error)" }} />
                <strong>Order Cancelled</strong>
              </div>
              <span className="muted" style={{ fontSize: "0.82rem" }}>
                {stageTimestampMap.get("CANCELLED")
                  ? new Date(stageTimestampMap.get("CANCELLED")!).toLocaleTimeString()
                  : ""}
              </span>
            </li>
          )}
        </ol>
      </section>

      <section className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          {tracking.canCancel ? (
            <span className="muted">You can cancel while the order is {tracking.status}.</span>
          ) : (
            <span className="muted" data-testid="cancel-unavailable-reason">
              {tracking.cancellationReason ?? "Cancellation is not available."}
            </span>
          )}
        </div>

        {tracking.canCancel && (
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => setCancelOpen(true)}
            data-testid="open-cancel-dialog-btn"
          >
            Cancel Order
          </button>
        )}
      </section>

      {orderDetail && (
        <section className="card" style={{ display: "grid", gap: "0.5rem" }}>
          <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Order Summary</h2>
          {orderDetail.items.map((item) => (
            <div key={item.id} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.9rem" }}>
              <span>
                {item.quantity} × {item.name}
              </span>
              <strong>{formatInrFromPaise(item.lineTotalPaise)}</strong>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid var(--border)", paddingTop: "0.55rem" }}>
            <strong>Total</strong>
            <strong>{formatInrFromPaise(orderDetail.pricing.totalAmountPaise)}</strong>
          </div>
        </section>
      )}

      <CancelOrderDialog
        open={cancelOpen}
        orderId={tracking.orderId}
        restaurantName={tracking.restaurant.name}
        status={tracking.status}
        totalFormatted={
          orderDetail ? formatInrFromPaise(orderDetail.pricing.totalAmountPaise) : ""
        }
        submitting={cancelling}
        onClose={() => setCancelOpen(false)}
        onConfirm={(reason) => void handleConfirmCancel(reason)}
      />
    </div>
  );
}

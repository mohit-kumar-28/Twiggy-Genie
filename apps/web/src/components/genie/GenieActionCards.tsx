import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, Radio, ShieldCheck, XCircle } from "lucide-react";
import { Link } from "react-router-dom";
import { paiseToRupees } from "@twiggy-genie/shared";
import { useOrderTracking } from "../../hooks/useOrderTracking";
import { DeliveryVisual } from "../DeliveryVisual";

export function OrderPreviewCard({
  preview,
  disabled,
  onConfirm,
  onRefreshPreview,
  onCancel
}: {
  preview: Record<string, unknown>;
  disabled: boolean;
  onConfirm: () => void;
  onRefreshPreview: () => void;
  onCancel: () => void;
}) {
  const expiresAt = String(preview.expires_at ?? "");
  const [msLeft, setMsLeft] = useState(() =>
    expiresAt ? Math.max(0, Date.parse(expiresAt) - Date.now()) : 300_000
  );

  useEffect(() => {
    if (!expiresAt) return;
    const t = setInterval(() => {
      setMsLeft(Math.max(0, Date.parse(expiresAt) - Date.now()));
    }, 1000);
    return () => clearInterval(t);
  }, [expiresAt]);

  const isExpired = expiresAt ? msLeft <= 0 : false;
  const rest = preview.restaurant as { name?: string } | undefined;
  const items =
    (preview.items as Array<{
      dish_id: string;
      name: string;
      quantity: number;
      line_total_paise: number;
    }>) ?? [];
  const pricing = (preview.pricing ?? {}) as {
    subtotal_paise?: number;
    delivery_fee_paise?: number;
    tax_paise?: number;
    total_amount_paise?: number;
  };
  const totalRupees = paiseToRupees(pricing.total_amount_paise ?? 0);
  const eta = Number(preview.estimated_delivery_minutes ?? 0);
  const secs = Math.floor(msLeft / 1000);

  return (
    <div className="genie-action-card" data-testid="genie-order-preview-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
        <strong>Order Preview — {rest?.name ?? "Restaurant"}</strong>
        <span className="tag-soft" style={{ fontSize: "0.75rem" }}>
          <Clock size={12} style={{ verticalAlign: "middle" }} />{" "}
          {isExpired ? "Expired" : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`}
        </span>
      </div>

      <div style={{ display: "grid", gap: "0.3rem", fontSize: "0.86rem" }}>
        {items.map((item) => (
          <div key={item.dish_id} style={{ display: "flex", justifyContent: "space-between" }}>
            <span>
              {item.quantity} × {item.name}
            </span>
            <span>₹{paiseToRupees(item.line_total_paise)}</span>
          </div>
        ))}
      </div>

      <div style={{ borderTop: "1px solid var(--border)", paddingTop: "0.45rem", display: "flex", justifyContent: "space-between", fontWeight: 700 }}>
        <span>Total Payable ({eta}m ETA)</span>
        <span>₹{totalRupees}</span>
      </div>

      {isExpired ? (
        <div className="alert alert-error" style={{ padding: "0.5rem 0.7rem", fontSize: "0.82rem" }}>
          Your order preview has expired. Review the latest prices before continuing.
        </div>
      ) : null}

      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
        {isExpired ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={disabled}
            onClick={onRefreshPreview}
          >
            Refresh Order Preview
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={disabled}
            onClick={onConfirm}
            data-testid="genie-confirm-order-btn"
          >
            <ShieldCheck size={14} />
            <span>Confirm &amp; Place Order — ₹{totalRupees}</span>
          </button>
        )}
        <Link to="/cart" className="btn btn-secondary btn-sm">
          Edit Cart
        </Link>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={disabled}
          onClick={onCancel}
        >
          Cancel Checkout
        </button>
      </div>
    </div>
  );
}

export function HighValueApprovalCard({
  message,
  disabled,
  onConfirm,
  onCancel
}: {
  message: string;
  disabled: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="genie-action-card warning" data-testid="genie-high-value-card">
      <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", color: "#b45309" }}>
        <AlertTriangle size={16} />
        <strong>Additional Confirmation Required (&gt; ₹2,000)</strong>
      </div>
      <p style={{ margin: 0, fontSize: "0.88rem" }}>{message}</p>
      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={disabled}
          onClick={onConfirm}
          data-testid="genie-high-value-confirm-btn"
        >
          Confirm High-Value Order
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={disabled}
          onClick={onCancel}
        >
          Go Back
        </button>
      </div>
    </div>
  );
}

export function OrderSuccessCard({ order }: { order: Record<string, unknown> }) {
  const orderId = String(order.order_id ?? "");
  const rest = order.restaurant as { name?: string } | undefined;
  const totalRupees = Number(order.total_amount_rupees ?? 0);
  const eta = Number(order.estimated_delivery_minutes ?? 0);

  return (
    <div className="genie-action-card success" data-testid="genie-order-success-card">
      <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", color: "#15803d" }}>
        <CheckCircle2 size={16} />
        <strong>Order Placed Successfully</strong>
      </div>
      <div style={{ fontSize: "0.86rem" }}>
        <div>Order ID: <code>{orderId}</code></div>
        <div>Restaurant: {rest?.name ?? "Restaurant"} · Total: ₹{totalRupees.toFixed(2)} · ETA: {eta}m</div>
      </div>
      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
        <Link to={`/orders/${encodeURIComponent(orderId)}/track`} className="btn btn-primary btn-sm">
          Track Order
        </Link>
        <Link to={`/orders/${encodeURIComponent(orderId)}`} className="btn btn-secondary btn-sm">
          View Details
        </Link>
      </div>
    </div>
  );
}

export function LiveOrderTrackingCard({
  orderId,
  onRequestCancel
}: {
  orderId: string;
  onRequestCancel: (orderId: string) => void;
}) {
  const { tracking, connectionState } = useOrderTracking(orderId);
  if (!tracking) return null;

  return (
    <div className="genie-action-card" data-testid="genie-live-tracking-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.4rem" }}>
        <strong>Live Order Tracking — {tracking.restaurant.name}</strong>
        <div style={{ display: "flex", gap: "0.35rem", alignItems: "center" }}>
          <span className="badge-default" data-testid="genie-tracking-status">{tracking.status}</span>
          <span className="tag-soft" style={{ fontSize: "0.72rem" }}>
            <Radio size={11} style={{ verticalAlign: "middle" }} /> {connectionState}
          </span>
        </div>
      </div>

      <DeliveryVisual status={tracking.status} progressPercentage={tracking.progressPercentage} />

      <div className="muted" style={{ fontSize: "0.8rem", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.4rem" }}>
        <span>
          {tracking.isTerminal
            ? tracking.status === "CANCELLED"
              ? `Cancelled${tracking.orderCancellationReason ? `: ${tracking.orderCancellationReason}` : ""}`
              : "Delivered (Simulated)"
            : `Simulated ETA: ~${Math.ceil(tracking.remainingSeconds / 60)}m (${tracking.progressPercentage}%)`}
        </span>
        {tracking.canCancel && (
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => onRequestCancel(orderId)}
          >
            Cancel Order
          </button>
        )}
      </div>
    </div>
  );
}

export function CancellationCard({
  disabled,
  onConfirm,
  onKeep
}: {
  disabled: boolean;
  onConfirm: () => void;
  onKeep: () => void;
}) {
  return (
    <div className="genie-action-card warning" data-testid="genie-cancel-confirm-card">
      <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", color: "#b45309" }}>
        <XCircle size={16} />
        <strong>Confirm Order Cancellation</strong>
      </div>
      <div style={{ display: "flex", gap: "0.5rem" }}>
        <button
          type="button"
          className="btn btn-danger btn-sm"
          disabled={disabled}
          onClick={onConfirm}
          data-testid="genie-confirm-cancel-btn"
        >
          Confirm Cancellation
        </button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={disabled} onClick={onKeep}>
          Keep Order
        </button>
      </div>
    </div>
  );
}

export function AgentErrorCard({
  code,
  message,
  retryAfterSeconds,
  onRetry
}: {
  code: string;
  message: string;
  retryAfterSeconds?: number;
  onRetry?: () => void;
}) {
  const [countdown, setCountdown] = useState<number>(retryAfterSeconds ?? 0);

  useEffect(() => {
    setCountdown(retryAfterSeconds ?? 0);
    if (!retryAfterSeconds || retryAfterSeconds <= 0) return;
    const timer = setInterval(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [retryAfterSeconds]);

  const isRateOrQuota =
    code === "AI_PROVIDER_QUOTA_EXCEEDED" ||
    code === "AI_PROVIDER_RATE_LIMITED" ||
    /rate|limit|quota/i.test(message);

  const title = isRateOrQuota
    ? "Genie needs a moment"
    : code === "AI_PROVIDER_TIMEOUT"
      ? "Taking longer than expected"
      : "Unable to complete request";

  const calmDescription = isRateOrQuota
    ? "AI requests are temporarily limited. Your cart and conversation remain saved, and you can continue browsing restaurants."
    : message;

  const canRetryNow =
    Boolean(onRetry) && code !== "AI_PROVIDER_QUOTA_EXCEEDED" && countdown <= 0;

  return (
    <div className="genie-calm-error-card" role="alert" data-testid="genie-error-card">
      <div className="genie-calm-error-head">
        <span className="genie-calm-error-icon" aria-hidden="true">
          <Clock size={16} />
        </span>
        <div>
          <strong>{title}</strong>
          <p className="genie-calm-error-msg">{calmDescription}</p>
        </div>
      </div>

      {countdown > 0 && (
        <p className="muted" style={{ margin: 0, fontSize: "0.8rem" }} data-testid="genie-retry-countdown">
          You can try again in {countdown}s.
        </p>
      )}

      <div className="genie-calm-error-actions">
        <Link to="/discover" className="btn btn-primary btn-sm">
          Browse restaurants
        </Link>
        {canRetryNow && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

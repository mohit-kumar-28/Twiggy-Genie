import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Clock, Info, MapPin, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  formatInrFromPaise,
  type OrderPreviewResponse
} from "@twiggy-genie/shared";
import { HighValueConfirmationDialog } from "../components/HighValueConfirmationDialog";
import { Alert, EmptyState, Skeleton } from "../components/ui";
import { useCart } from "../context/CartContext";
import { api, ApiClientError, ordersApi, type AddressRecord } from "../lib/api";

function formatCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const min = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const sec = String(totalSec % 60).padStart(2, "0");
  return `${min}:${sec}`;
}

export function CheckoutPage() {
  const navigate = useNavigate();
  const { cart, refreshCart, closeDrawer } = useCart();

  const [addresses, setAddresses] = useState<AddressRecord[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>("");
  const [preview, setPreview] = useState<OrderPreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [msRemaining, setMsRemaining] = useState<number>(0);
  const [highValueChallenge, setHighValueChallenge] = useState<{
    additionalConfirmationId: string;
    totalAmountPaise: number;
  } | null>(null);

  const loadPreview = useCallback(
    async (addressIdOverride?: string) => {
      setLoading(true);
      setError(null);
      setHighValueChallenge(null);
      try {
        const res = await ordersApi.preview({
          ...(addressIdOverride ? { addressId: addressIdOverride } : {}),
          ...(cart?.version ? { cartVersion: cart.version } : {})
        });
        setPreview(res);
        setMsRemaining(Math.max(0, new Date(res.expiresAt).getTime() - Date.now()));
      } catch (err) {
        setPreview(null);
        setError(err instanceof ApiClientError ? err.message : "Failed to generate order preview.");
      } finally {
        setLoading(false);
      }
    },
    [cart?.version]
  );

  useEffect(() => {
    api
      .listAddresses()
      .then((res) => {
        setAddresses(res.addresses);
        const def = res.addresses.find((a) => a.isDefault);
        if (def) setSelectedAddressId(def.id);
      })
      .catch(() => setAddresses([]));
  }, []);

  useEffect(() => {
    void loadPreview(selectedAddressId || undefined);
  }, [loadPreview, selectedAddressId]);

  useEffect(() => {
    if (!preview) return;
    const interval = setInterval(() => {
      const rem = Math.max(0, new Date(preview.expiresAt).getTime() - Date.now());
      setMsRemaining(rem);
      if (rem === 0) {
        setHighValueChallenge(null);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [preview]);

  const isExpired = preview !== null && msRemaining <= 0;

  const handlePlaceOrder = async (additionalConfirmationId?: string) => {
    if (!preview || isExpired || placing) return;
    setPlacing(true);
    setError(null);

    try {
      const order = await ordersApi.place({
        confirmationId: preview.confirmationId,
        ...(additionalConfirmationId ? { additionalConfirmationId } : {})
      });
      setPreview(null);
      setHighValueChallenge(null);
      closeDrawer();
      await refreshCart();
      navigate(`/orders/${encodeURIComponent(order.orderId)}/success`, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "ADDITIONAL_CONFIRMATION_REQUIRED") {
        const challengeId = err.details?.additionalConfirmationId as string | undefined;
        const totalPaise = err.details?.totalAmountPaise as number | undefined;
        if (challengeId && totalPaise !== undefined) {
          setHighValueChallenge({
            additionalConfirmationId: challengeId,
            totalAmountPaise: totalPaise
          });
          return;
        }
      }
      setHighValueChallenge(null);
      setError(err instanceof ApiClientError ? err.message : "Failed to place order.");
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      <div className="profile-header" style={{ marginBottom: 0 }}>
        <div>
          <Link to="/cart" className="muted" style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem", fontSize: "0.88rem" }}>
            <ArrowLeft size={14} /> Back to Cart
          </Link>
          <h1 style={{ margin: "0.25rem 0 0", fontSize: "clamp(1.4rem, 2.5vw, 1.85rem)" }}>
            Review &amp; Confirm Order
          </h1>
        </div>
        <span className="tag-soft">1. Cart → 2. Preview → 3. Confirmation</span>
      </div>

      {error && (
        <Alert
          variant="error"
          action={
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void loadPreview(selectedAddressId || undefined)}
            >
              <RefreshCw size={14} /> Refresh
            </button>
          }
        >
          {error}
        </Alert>
      )}

      {loading ? (
        <div className="checkout-grid">
          <div className="card" style={{ display: "grid", gap: "0.75rem" }}>
            <Skeleton height={24} width="45%" />
            <Skeleton height={90} />
          </div>
          <div className="card" style={{ display: "grid", gap: "0.75rem" }}>
            <Skeleton height={160} />
          </div>
        </div>
      ) : !preview ? (
        <EmptyState
          title="Unable to preview checkout"
          description="Return to your cart to review items or resolve any dietary/budget notices."
          action={
            <Link to="/cart" className="btn btn-primary btn-sm">
              Return to Cart
            </Link>
          }
        />
      ) : (
        <div className="checkout-grid">
          <div style={{ display: "grid", gap: "1.1rem", alignContent: "start" }}>
            {isExpired && (
              <div className="alert alert-error" role="alert" data-testid="preview-expired-banner">
                <span>Your order preview has expired. Refresh to inspect current prices.</span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void loadPreview(selectedAddressId || undefined)}
                >
                  Refresh Preview
                </button>
              </div>
            )}

            <section className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Delivery Address</h2>
                  <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.9rem" }}>
                    <MapPin size={14} style={{ verticalAlign: "middle" }} />{" "}
                    {preview.delivery.label}
                    {preview.delivery.addressLine ? ` — ${preview.delivery.addressLine}` : ""} (
                    {preview.delivery.city})
                    {preview.delivery.isApproximate ? " · City reference" : ""}
                  </p>
                </div>
                <span className="tag-soft">
                  <Clock size={13} style={{ verticalAlign: "middle" }} />{" "}
                  {preview.delivery.estimatedDeliveryMinutes} min ETA
                </span>
              </div>

              {addresses.length > 0 && (
                <div className="field" style={{ marginTop: "0.85rem" }}>
                  <label htmlFor="checkout-address">Change Delivery Address</label>
                  <select
                    id="checkout-address"
                    className="select"
                    value={selectedAddressId}
                    onChange={(e) => setSelectedAddressId(e.target.value)}
                  >
                    <option value="">Default / City Reference</option>
                    {addresses.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label} — {a.addressLine} ({a.city})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </section>

            <section className="card" style={{ display: "grid", gap: "0.85rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: "1.05rem" }}>{preview.restaurant.name}</h2>
                  <p className="muted" style={{ margin: "0.15rem 0 0", fontSize: "0.88rem" }}>
                    {preview.restaurant.cuisine} · {preview.restaurant.city}
                  </p>
                </div>
                <Link to="/cart" className="btn btn-secondary btn-sm">
                  Edit Cart
                </Link>
              </div>

              <div style={{ display: "grid", gap: "0.55rem", borderTop: "1px solid var(--border)", paddingTop: "0.75rem" }}>
                {preview.items.map((item) => (
                  <div
                    key={item.dishId}
                    style={{ display: "flex", justifyContent: "space-between", fontSize: "0.92rem" }}
                  >
                    <span>
                      {item.quantity} × <strong>{item.name}</strong> ({item.vegType})
                    </span>
                    <strong>{formatInrFromPaise(item.lineTotalPaise)}</strong>
                  </div>
                ))}
              </div>
            </section>

            <div className="alert alert-info">
              <Info size={16} aria-hidden="true" />
              <span>
                Simulated ordering environment: no payment card or real financial transaction is processed.
              </span>
            </div>
          </div>

          <aside className="checkout-aside">
            <section className="card menu-cart-sticky" style={{ display: "grid", gap: "0.85rem" }}>
              <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Price Summary</h2>
              <dl className="summary-rows">
                <div>
                  <dt>Subtotal</dt>
                  <dd>{formatInrFromPaise(preview.pricing.subtotalPaise)}</dd>
                </div>
                {preview.pricing.deliveryFeePaise > 0 && (
                  <div>
                    <dt>Delivery fee</dt>
                    <dd>{formatInrFromPaise(preview.pricing.deliveryFeePaise)}</dd>
                  </div>
                )}
                {preview.pricing.packagingFeePaise > 0 && (
                  <div>
                    <dt>Packaging fee</dt>
                    <dd>{formatInrFromPaise(preview.pricing.packagingFeePaise)}</dd>
                  </div>
                )}
                {preview.pricing.taxPaise > 0 && (
                  <div>
                    <dt>Taxes</dt>
                    <dd>{formatInrFromPaise(preview.pricing.taxPaise)}</dd>
                  </div>
                )}
                <div className="summary-total">
                  <dt>Total to pay</dt>
                  <dd data-testid="checkout-total">
                    {formatInrFromPaise(preview.pricing.totalAmountPaise)}
                  </dd>
                </div>
              </dl>

              {preview.budget.effectiveBudgetPaise !== null && (
                <p className="muted" style={{ margin: 0, fontSize: "0.82rem" }}>
                  Saved budget: {formatInrFromPaise(preview.budget.effectiveBudgetPaise)} ·
                  Remaining:{" "}
                  {preview.budget.remainingBudgetPaise !== null
                    ? formatInrFromPaise(preview.budget.remainingBudgetPaise)
                    : "—"}
                </p>
              )}

              <div className="checkout-security-strip">
                <span className="muted" data-testid="preview-countdown">
                  <ShieldCheck size={14} style={{ verticalAlign: "middle" }} />{" "}
                  {isExpired
                    ? "Preview expired"
                    : `Preview valid for ${formatCountdown(msRemaining)}`}
                </span>
                {preview.requiresAdditionalConfirmation && (
                  <span className="ui-badge ui-badge-warning">
                    <ShieldAlert size={12} /> Extra approval &gt; ₹2,000
                  </span>
                )}
              </div>

              <button
                type="button"
                className="btn btn-primary btn-lg"
                style={{ width: "100%" }}
                disabled={isExpired || placing}
                onClick={() => void handlePlaceOrder()}
                data-testid="place-order-btn"
              >
                {placing
                  ? "Confirming..."
                  : `Confirm & Place Order — ${formatInrFromPaise(preview.pricing.totalAmountPaise)}`}
              </button>
            </section>
          </aside>
        </div>
      )}

      <HighValueConfirmationDialog
        open={highValueChallenge !== null}
        restaurantName={preview?.restaurant.name ?? "Restaurant"}
        totalAmountPaise={highValueChallenge?.totalAmountPaise ?? 0}
        submitting={placing}
        onCancel={() => setHighValueChallenge(null)}
        onConfirm={() => {
          if (highValueChallenge) {
            void handlePlaceOrder(highValueChallenge.additionalConfirmationId);
          }
        }}
      />
    </div>
  );
}

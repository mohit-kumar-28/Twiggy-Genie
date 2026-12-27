import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Check, Copy, Lock, Plus, Radio, Unlock, Users } from "lucide-react";
import { paiseToRupees } from "@twiggy-genie/shared";
import { HighValueConfirmationDialog } from "../components/HighValueConfirmationDialog";
import { Alert, Avatar, Badge, ErrorState, FoodImage, Skeleton } from "../components/ui";
import { ApiClientError, discoveryApi, groupsApi, type DishView, type GroupOrderDetailView } from "../lib/api";

export function GroupOrderPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const [group, setGroup] = useState<GroupOrderDetailView | null>(null);
  const [menu, setMenu] = useState<DishView[]>([]);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [previewConfId, setPreviewConfId] = useState<string | null>(null);
  const [highValueChallenge, setHighValueChallenge] = useState<{
    additionalConfirmationId: string;
    totalAmountPaise: number;
  } | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!groupId) return;
    try {
      const g = await groupsApi.get(groupId);
      setGroup(g);
      const m = await discoveryApi.getRestaurantMenu(g.restaurant.id, { availableOnly: true, limit: 20 });
      setMenu(m.dishes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load group.");
    }
  }, [groupId]);

  useEffect(() => {
    void load();
    if (!groupId) return;
    const apiBase = import.meta.env.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL).replace(/\/+$/, "")
      : "";
    const es = new EventSource(`${apiBase}/api/groups/${encodeURIComponent(groupId)}/events`, {
      withCredentials: true
    });
    es.onopen = () => setLiveConnected(true);
    es.onerror = () => setLiveConnected(false);
    const refresh = () => void load();
    es.addEventListener("group.member_joined", refresh);
    es.addEventListener("group.item_added", refresh);
    es.addEventListener("group.item_updated", refresh);
    es.addEventListener("group.item_removed", refresh);
    es.addEventListener("group.locked", refresh);
    es.addEventListener("group.unlocked", refresh);
    es.addEventListener("group.order_placed", refresh);
    return () => es.close();
  }, [groupId, load]);

  if (!group && !error) {
    return (
      <div className="narrow card" style={{ display: "grid", gap: "0.75rem" }}>
        <Skeleton height={28} width="50%" />
        <Skeleton height={110} />
      </div>
    );
  }

  if (!group) {
    return <ErrorState message={error ?? "Group not found."} onRetry={() => void load()} />;
  }

  const handleInvite = async () => {
    setError(null);
    setCopiedInvite(false);
    try {
      const res = await groupsApi.createInvite(group.id);
      setInviteUrl(res.inviteUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create invite.");
    }
  };

  const handleCopyInvite = async () => {
    if (!inviteUrl) return;
    await navigator.clipboard?.writeText(inviteUrl);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  const handleAddDish = async (dishId: string) => {
    setError(null);
    try {
      const next = await groupsApi.addItem(group.id, dishId, 1);
      setGroup(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add dish.");
    }
  };

  const handleLockAndPreview = async () => {
    setError(null);
    try {
      if (group.status === "OPEN") {
        await groupsApi.lock(group.id);
      }
      const prev = await groupsApi.preview(group.id);
      setPreviewConfId(prev.confirmationId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not preview group order.");
    }
  };

  const handleUnlock = async () => {
    setError(null);
    try {
      await groupsApi.unlock(group.id);
      setPreviewConfId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unlock group.");
    }
  };

  const handlePlace = async (additionalConfirmationId?: string) => {
    if (!previewConfId || placing) return;
    setPlacing(true);
    setError(null);
    try {
      await groupsApi.place(group.id, previewConfId, additionalConfirmationId);
      setPreviewConfId(null);
      setHighValueChallenge(null);
      await load();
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
      setError(err instanceof Error ? err.message : "Could not place group order.");
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      <Link to="/groups" className="muted" style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem", fontSize: "0.88rem" }}>
        <ArrowLeft size={14} /> All Group Orders
      </Link>

      <section className="card" style={{ display: "grid", gap: "0.85rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.75rem", alignItems: "flex-start" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
              <h1 style={{ margin: 0, fontSize: "clamp(1.35rem, 2.4vw, 1.75rem)" }}>{group.name}</h1>
              <Badge tone={group.myRole === "HOST" ? "primary" : "neutral"}>{group.myRole}</Badge>
              <Badge tone={group.status === "ORDERED" ? "success" : group.status === "LOCKED" ? "warning" : "info"}>
                {group.status}
              </Badge>
            </div>
            <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.9rem" }}>
              {group.restaurant.name} ({group.restaurant.cuisine}) · Total ₹
              {paiseToRupees(group.pricing.totalAmountPaise).toLocaleString("en-IN")}
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
            <span className="tag-soft">
              <Radio size={12} style={{ verticalAlign: "middle" }} /> {liveConnected ? "Live Sync" : "Connected"}
            </span>
            {group.myRole === "HOST" && group.status === "OPEN" && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleInvite()}>
                <Users size={14} /> Invite Link
              </button>
            )}
          </div>
        </div>

        {error && <Alert variant="error">{error}</Alert>}

        {inviteUrl && (
          <div className="token-box">
            <span className="muted" style={{ fontSize: "0.85rem" }}>
              Invitation ready to share with participants (single-group invite).
            </span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleCopyInvite()}>
              {copiedInvite ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedInvite ? "Copied Link" : "Copy Invitation Link"}</span>
            </button>
          </div>
        )}

        {group.finalOrderId && (
          <Alert variant="success" title="Group order placed">
            Order #{group.finalOrderId} has been placed!{" "}
            <Link to={`/orders/${encodeURIComponent(group.finalOrderId)}/track`}>Track Live Order →</Link>
          </Alert>
        )}
      </section>

      <div className="checkout-grid">
        <div style={{ display: "grid", gap: "1.15rem", alignContent: "start" }}>
          {group.status === "OPEN" && (
            <section className="card" style={{ display: "grid", gap: "0.75rem" }}>
              <h2 style={{ margin: 0, fontSize: "1.05rem" }}>
                Eligible Menu — {group.restaurant.name}
              </h2>
              <div style={{ display: "grid", gap: "0.6rem" }}>
                {menu.map((d) => (
                  <div key={d.id} className="group-menu-row">
                    <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", minWidth: 0 }}>
                      <FoodImage
                        dishName={d.name}
                        cuisine={group.restaurant.cuisine}
                        vegType={d.vegType}
                        jainFriendly={d.jainFriendly}
                        width={46}
                        height={46}
                        className="genie-cart-item-img"
                      />
                      <div>
                        <strong>{d.name}</strong>
                        <div className="muted" style={{ fontSize: "0.82rem" }}>
                          ₹{paiseToRupees(d.pricePaise)} · {d.vegType}
                        </div>
                      </div>
                    </div>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleAddDish(d.id)}>
                      <Plus size={14} /> Add
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="card" style={{ display: "grid", gap: "0.75rem" }}>
            <h2 style={{ margin: 0, fontSize: "1.05rem" }}>
              Group Cart Breakdown ({group.items.length} items)
            </h2>
            {group.items.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>No dishes added to this group cart yet.</p>
            ) : (
              <div style={{ display: "grid", gap: "0.45rem" }}>
                {group.items.map((it) => (
                  <div key={it.id} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.9rem" }}>
                    <span>
                      {it.quantity} × <strong>{it.dishName}</strong>{" "}
                      <span className="muted">by {it.memberName}</span>
                    </span>
                    <strong>₹{paiseToRupees(it.lineTotalPaise)}</strong>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside style={{ display: "grid", gap: "1.1rem", alignContent: "start" }}>
          <section className="card menu-cart-sticky" style={{ display: "grid", gap: "0.85rem" }}>
            <h2 style={{ margin: 0, fontSize: "1.05rem" }}>
              Participants ({group.members.length})
            </h2>
            <p className="muted" style={{ margin: 0, fontSize: "0.8rem" }}>
              Individual dietary &amp; allergen filters are checked server-side without exposing private preferences.
            </p>
            <div style={{ display: "grid", gap: "0.55rem" }}>
              {group.members.map((m) => (
                <div key={m.memberId} className="group-member-row">
                  <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
                    <Avatar name={m.displayName} size="sm" />
                    <div>
                      <strong style={{ fontSize: "0.88rem" }}>{m.displayName}</strong>
                      <span className="muted" style={{ display: "block", fontSize: "0.74rem" }}>
                        {m.role}
                      </span>
                    </div>
                  </div>
                  <div style={{ textAlign: "right", fontSize: "0.84rem" }}>
                    <strong>₹{paiseToRupees(m.allocatedTotalPaise)}</strong>
                    <span className="muted" style={{ display: "block", fontSize: "0.72rem" }}>
                      Items ₹{paiseToRupees(m.subtotalPaise)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <dl className="summary-rows">
              <div>
                <dt>Group Subtotal</dt>
                <dd>₹{paiseToRupees(group.pricing.subtotalPaise)}</dd>
              </div>
              <div className="summary-total">
                <dt>Payable Total</dt>
                <dd>₹{paiseToRupees(group.pricing.totalAmountPaise)}</dd>
              </div>
            </dl>

            {group.myRole === "HOST" && (group.status === "OPEN" || group.status === "LOCKED") ? (
              <div style={{ display: "grid", gap: "0.5rem" }}>
                <button type="button" className="btn btn-secondary" onClick={() => void handleLockAndPreview()}>
                  <Lock size={14} />
                  <span>{group.status === "OPEN" ? "Lock & Preview Group Order" : "Refresh Preview"}</span>
                </button>
                {group.status === "LOCKED" && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleUnlock()}>
                    <Unlock size={14} /> Unlock Group Cart
                  </button>
                )}
                {previewConfId && (
                  <button type="button" className="btn btn-primary" disabled={placing} onClick={() => void handlePlace()}>
                    {placing ? "Placing..." : "Confirm & Place Group Order"}
                  </button>
                )}
              </div>
            ) : (
              group.myRole !== "HOST" && (
                <p className="muted" style={{ margin: 0, fontSize: "0.82rem" }}>
                  Only the group host can lock and submit the final group order.
                </p>
              )
            )}
          </section>
        </aside>
      </div>

      <HighValueConfirmationDialog
        open={highValueChallenge !== null}
        restaurantName={group.restaurant.name}
        totalAmountPaise={highValueChallenge?.totalAmountPaise ?? 0}
        submitting={placing}
        onCancel={() => setHighValueChallenge(null)}
        onConfirm={() => {
          if (highValueChallenge) {
            void handlePlace(highValueChallenge.additionalConfirmationId);
          }
        }}
      />
    </div>
  );
}

import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { paiseToRupees } from "@twiggy-genie/shared";
import { discoveryApi, groupsApi, type DishView, type GroupOrderDetailView } from "../lib/api";

export function GroupOrderPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const [group, setGroup] = useState<GroupOrderDetailView | null>(null);
  const [menu, setMenu] = useState<DishView[]>([]);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [previewConfId, setPreviewConfId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!groupId) return;
    try {
      const g = await groupsApi.get(groupId);
      setGroup(g);
      const m = await discoveryApi.getRestaurantMenu(g.restaurant.id, { availableOnly: true, limit: 15 });
      setMenu(m.dishes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load group.");
    }
  };

  useEffect(() => {
    void load();
    if (!groupId) return;
    const apiBase = import.meta.env.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL).replace(/\/+$/, "")
      : "";
    const es = new EventSource(`${apiBase}/api/groups/${encodeURIComponent(groupId)}/events`, {
      withCredentials: true
    });
    const refresh = () => void load();
    es.addEventListener("group.member_joined", refresh);
    es.addEventListener("group.item_added", refresh);
    es.addEventListener("group.item_updated", refresh);
    es.addEventListener("group.item_removed", refresh);
    es.addEventListener("group.locked", refresh);
    es.addEventListener("group.unlocked", refresh);
    es.addEventListener("group.order_placed", refresh);
    return () => es.close();
  }, [groupId]);

  if (!group) return <p className="muted">{error ?? "Loading group order..."}</p>;

  const handleInvite = async () => {
    const res = await groupsApi.createInvite(group.id);
    setInviteUrl(res.inviteUrl);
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

  const handlePlace = async () => {
    if (!previewConfId) return;
    setError(null);
    try {
      await groupsApi.place(group.id, previewConfId);
      setPreviewConfId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not place group order.");
    }
  };

  return (
    <div style={{ display: "grid", gap: "1.25rem", maxWidth: 980 }}>
      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.75rem" }}>
          <div>
            <h1 style={{ margin: 0 }}>{group.name}</h1>
            <p className="muted" style={{ margin: "0.25rem 0 0" }}>
              {group.restaurant.name} · Status: <strong>{group.status}</strong> · Total: ₹
              {paiseToRupees(group.pricing.totalAmountPaise)}
            </p>
          </div>
          {group.myRole === "HOST" && group.status === "OPEN" && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleInvite()}>
              Generate Invite Link
            </button>
          )}
        </div>
        {error && <div className="alert alert-error" style={{ marginTop: "0.75rem" }}>{error}</div>}
        {inviteUrl && (
          <div className="alert alert-success" style={{ marginTop: "0.75rem" }}>
            Invite link: <code>{inviteUrl}</code>
          </div>
        )}
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Participants &amp; Contributions</h2>
        <ul>
          {group.members.map((m) => (
            <li key={m.memberId}>
              <strong>{m.displayName}</strong> ({m.role}) — Items ₹{paiseToRupees(m.subtotalPaise)} · Est. Total ₹
              {paiseToRupees(m.allocatedTotalPaise)}
            </li>
          ))}
        </ul>
      </div>

      {group.status === "OPEN" && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Eligible Menu ({group.restaurant.name})</h2>
          <div style={{ display: "grid", gap: "0.5rem" }}>
            {menu.map((d) => (
              <div
                key={d.id}
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--border)", paddingBottom: "0.5rem" }}
              >
                <div>
                  <strong>{d.name}</strong> — ₹{paiseToRupees(d.pricePaise)}
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleAddDish(d.id)}>
                  Add
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {group.myRole === "HOST" && (group.status === "OPEN" || group.status === "LOCKED") && (
        <div className="card" style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-secondary" onClick={() => void handleLockAndPreview()}>
            {group.status === "OPEN" ? "Lock & Preview Group Order" : "Refresh Preview"}
          </button>
          {previewConfId && (
            <button type="button" className="btn btn-primary" onClick={() => void handlePlace()}>
              Confirm &amp; Place Group Order
            </button>
          )}
        </div>
      )}
    </div>
  );
}

import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Plus, Users } from "lucide-react";
import { paiseToRupees } from "@twiggy-genie/shared";
import { Avatar, Badge, EmptyState, ErrorState, Skeleton } from "../components/ui";
import { discoveryApi, groupsApi, type RestaurantSummaryView } from "../lib/api";

export function GroupsPage() {
  const navigate = useNavigate();
  const [groups, setGroups] = useState<Awaited<ReturnType<typeof groupsApi.list>>["groups"]>([]);
  const [restaurants, setRestaurants] = useState<RestaurantSummaryView[]>([]);
  const [name, setName] = useState("Team Lunch");
  const [restaurantId, setRestaurantId] = useState("");
  const [budget, setBudget] = useState("2000");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    Promise.all([groupsApi.list(), discoveryApi.getRestaurants({ openOnly: true, limit: 15 })])
      .then(([g, r]) => {
        setGroups(g.groups);
        setRestaurants(r.restaurants);
        if (r.restaurants[0]) setRestaurantId(r.restaurants[0].id);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load groups."))
      .finally(() => setLoading(false));
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setError(null);
    setCreating(true);
    try {
      const created = await groupsApi.create({
        name: name.trim(),
        restaurantId,
        groupBudgetRupees: budget ? Number(budget) : undefined
      });
      navigate(`/groups/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create group.");
    } finally {
      setCreating(false);
    }
  };

  const activeGroups = groups.filter((g) => g.status === "OPEN" || g.status === "LOCKED");
  const recentGroups = groups.filter((g) => g.status !== "OPEN" && g.status !== "LOCKED");

  return (
    <div style={{ display: "grid", gap: "1.5rem" }}>
      <div className="section-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "clamp(1.4rem, 2.5vw, 1.85rem)" }}>Group Ordering</h1>
          <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.9rem" }}>
            Collaborate on a single shared restaurant cart while protecting everyone&apos;s private
            diet and allergen profile.
          </p>
        </div>
      </div>

      {error && <ErrorState message={error} />}

      <div className="checkout-grid">
        {/* Left: Group Lists */}
        <div style={{ display: "grid", gap: "1.25rem", alignContent: "start" }}>
          <section className="card" style={{ display: "grid", gap: "0.9rem" }}>
            <h2 style={{ margin: 0, fontSize: "1.08rem" }}>
              Active Groups ({activeGroups.length})
            </h2>
            {loading ? (
              <div style={{ display: "grid", gap: "0.6rem" }}>
                <Skeleton height={64} />
                <Skeleton height={64} />
              </div>
            ) : activeGroups.length === 0 ? (
              <EmptyState
                icon={<Users size={26} />}
                title="No active group sessions"
                description="Create a group order on the right or join one using an invite link shared by your host."
              />
            ) : (
              <div className="card-list">
                {activeGroups.map((g) => (
                  <Link
                    key={g.id}
                    to={`/groups/${g.id}`}
                    className="group-dash-card"
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                      <Avatar name={g.name} size="md" />
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap" }}>
                          <strong>{g.name}</strong>
                          <Badge tone="primary">{g.role}</Badge>
                          <Badge tone={g.status === "LOCKED" ? "warning" : "success"}>{g.status}</Badge>
                        </div>
                        <p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.84rem" }}>
                          {g.restaurant.name} · {g.participantCount} participant{g.participantCount === 1 ? "" : "s"}
                        </p>
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                      <strong>₹{paiseToRupees(g.subtotalPaise).toLocaleString("en-IN")}</strong>
                      <ArrowRight size={15} className="muted" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {recentGroups.length > 0 && (
            <section className="card" style={{ display: "grid", gap: "0.75rem" }}>
              <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Recent &amp; Completed Groups</h2>
              <div className="card-list">
                {recentGroups.map((g) => (
                  <Link key={g.id} to={`/groups/${g.id}`} className="group-dash-card">
                    <div>
                      <strong>{g.name}</strong> · <Badge tone="neutral">{g.status}</Badge>
                      <div className="muted" style={{ fontSize: "0.84rem" }}>
                        {g.restaurant.name} · {g.participantCount} participants
                      </div>
                    </div>
                    <strong>₹{paiseToRupees(g.subtotalPaise).toLocaleString("en-IN")}</strong>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right: Create Group Form */}
        <aside>
          <section className="card menu-cart-sticky">
            <h2 style={{ marginTop: 0, marginBottom: "0.35rem", fontSize: "1.08rem" }}>
              Start a Group Order
            </h2>
            <p className="muted" style={{ marginTop: 0, marginBottom: "1rem", fontSize: "0.86rem" }}>
              As host, you choose an open kitchen and manage checkout once members add their dishes.
            </p>
            <form onSubmit={(e) => void handleCreate(e)} className="form-grid">
              <div className="field">
                <label htmlFor="grp-name">Group Name</label>
                <input
                  id="grp-name"
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="grp-rest">Restaurant</label>
                <select
                  id="grp-rest"
                  className="select"
                  value={restaurantId}
                  onChange={(e) => setRestaurantId(e.target.value)}
                  required
                >
                  {restaurants.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.cuisine})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="grp-budget">Group Budget (₹, optional)</label>
                <input
                  id="grp-budget"
                  className="input"
                  type="number"
                  min={0}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={!restaurantId || creating}>
                <Plus size={16} />
                <span>{creating ? "Creating..." : "Create Group Order"}</span>
              </button>
            </form>
          </section>
        </aside>
      </div>
    </div>
  );
}

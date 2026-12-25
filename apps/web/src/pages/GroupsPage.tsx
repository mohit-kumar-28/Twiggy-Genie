import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { paiseToRupees } from "@twiggy-genie/shared";
import { discoveryApi, groupsApi, type RestaurantSummaryView } from "../lib/api";

export function GroupsPage() {
  const navigate = useNavigate();
  const [groups, setGroups] = useState<Awaited<ReturnType<typeof groupsApi.list>>["groups"]>([]);
  const [restaurants, setRestaurants] = useState<RestaurantSummaryView[]>([]);
  const [name, setName] = useState("Team Lunch");
  const [restaurantId, setRestaurantId] = useState("");
  const [budget, setBudget] = useState("2000");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([groupsApi.list(), discoveryApi.getRestaurants({ openOnly: true, limit: 15 })])
      .then(([g, r]) => {
        setGroups(g.groups);
        setRestaurants(r.restaurants);
        if (r.restaurants[0]) setRestaurantId(r.restaurants[0].id);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load groups."));
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const created = await groupsApi.create({
        name: name.trim(),
        restaurantId,
        groupBudgetRupees: budget ? Number(budget) : undefined
      });
      navigate(`/groups/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create group.");
    }
  };

  return (
    <div style={{ display: "grid", gap: "1.25rem", maxWidth: 920 }}>
      <div className="card">
        <h1 style={{ marginTop: 0 }}>Start a Group Order</h1>
        {error && <div className="alert alert-error">{error}</div>}
        <form onSubmit={(e) => void handleCreate(e)} style={{ display: "grid", gap: "0.75rem", maxWidth: 460 }}>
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
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={!restaurantId}>
            Create Group Order
          </button>
        </form>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Your Active Groups</h2>
        {groups.length === 0 ? (
          <p className="muted">You have not joined or created any group orders yet.</p>
        ) : (
          <div style={{ display: "grid", gap: "0.75rem" }}>
            {groups.map((g) => (
              <Link
                key={g.id}
                to={`/groups/${g.id}`}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "0.75rem",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius)",
                  textDecoration: "none",
                  color: "inherit"
                }}
              >
                <div>
                  <strong>{g.name}</strong> ({g.role})
                  <div className="muted" style={{ fontSize: "0.85rem" }}>
                    {g.restaurant.name} · {g.participantCount} participants · {g.status}
                  </div>
                </div>
                <strong>₹{paiseToRupees(g.subtotalPaise)}</strong>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

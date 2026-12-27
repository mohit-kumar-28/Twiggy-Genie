import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Heart, RotateCcw, ShieldCheck } from "lucide-react";
import { paiseToRupees, type SupportedLanguage } from "@twiggy-genie/shared";
import { Alert, ConfirmDialog, EmptyState, ErrorState, FoodImage, Skeleton, Toggle } from "../components/ui";
import { preferencesApi, type PreferenceSettingsView } from "../lib/api";

export function PreferencesPage() {
  const navigate = useNavigate();
  const [settings, setSettings] = useState<PreferenceSettingsView | null>(null);
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof preferencesApi.getSummary>> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const load = async () => {
    try {
      const [s, sum] = await Promise.all([preferencesApi.getSettings(), preferencesApi.getSummary()]);
      setSettings(s);
      setSummary(sum);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load preferences.");
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const update = async (patch: Partial<PreferenceSettingsView>) => {
    if (!settings) return;
    setNotice(null);
    setError(null);
    try {
      const next = await preferencesApi.updateSettings(patch);
      setSettings(next);
      setNotice("Preferences saved.");
      if (patch.memoryEnabled !== undefined) {
        const sum = await preferencesApi.getSummary();
        setSummary(sum);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update preferences.");
    }
  };

  const handleReorder = async () => {
    try {
      await preferencesApi.prepareReorder();
      navigate("/cart");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reorder could not be prepared.");
    }
  };

  const handleReset = async () => {
    try {
      await preferencesApi.resetMemory();
      setConfirmReset(false);
      setNotice("Preference memory reset. Historical order records remain preserved.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed.");
    }
  };

  if (!settings && !error) {
    return (
      <div className="narrow card" style={{ display: "grid", gap: "0.75rem" }}>
        <Skeleton height={28} width="50%" />
        <Skeleton height={160} />
      </div>
    );
  }

  return (
    <div className="narrow" style={{ display: "grid", gap: "1.25rem" }}>
      <div className="section-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "clamp(1.4rem, 2.5vw, 1.8rem)" }}>
            Preferences, Language &amp; Memory
          </h1>
          <p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.9rem" }}>
            Control conversational memory, Hinglish/Hindi chat preferences, voice replies, and weather
            discovery.
          </p>
        </div>
      </div>

      {notice && <Alert variant="success">{notice}</Alert>}
      {error && <ErrorState message={error} onRetry={() => void load()} />}

      {settings && (
        <section className="card" style={{ display: "grid", gap: "0.9rem" }}>
          <h2 style={{ margin: 0, fontSize: "1.08rem" }}>Personalization &amp; Voice Controls</h2>

          <Toggle
            label="Preference Memory"
            description="Learn favorite cuisines and usual dishes only from your delivered personal orders."
            checked={settings.memoryEnabled}
            onChange={(checked) => void update({ memoryEnabled: checked })}
          />
          <Toggle
            label="Personalized Recommendations"
            description="Highlight usual picks and preferred cuisines in Discover and Genie."
            checked={settings.personalizationEnabled}
            onChange={(checked) => void update({ personalizationEnabled: checked })}
          />
          <Toggle
            label="Spoken Voice Replies"
            description="Read Genie assistant responses aloud when voice replies are active."
            checked={settings.voiceRepliesEnabled}
            onChange={(checked) => void update({ voiceRepliesEnabled: checked })}
          />
          <Toggle
            label="City-Level Weather Suggestions"
            description="Use Open-Meteo city conditions for time and weather-aware meal prompts."
            checked={settings.weatherSuggestionsEnabled}
            onChange={(checked) => void update({ weatherSuggestionsEnabled: checked })}
          />

          <div className="two-col" style={{ paddingTop: "0.35rem", alignItems: "end" }}>
            <div className="field">
              <label htmlFor="pref-language">Preferred Chat Language</label>
              <select
                id="pref-language"
                className="select"
                value={settings.preferredLanguage}
                onChange={(e) =>
                  void update({ preferredLanguage: e.target.value as SupportedLanguage })
                }
              >
                <option value="auto">Auto (English + Hinglish)</option>
                <option value="en">English</option>
                <option value="hinglish">Hinglish</option>
                <option value="hi">हिन्दी</option>
              </select>
            </div>
            <div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmReset(true)}>
                <RotateCcw size={14} />
                <span>Reset Preference Memory</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {summary && summary.memoryEnabled && (
        <section className="card" style={{ display: "grid", gap: "1rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
            <h2 style={{ margin: 0, fontSize: "1.08rem" }}>Your Order Memory</h2>
            <span className="tag-soft">{summary.deliveredOrderCount} delivered orders analyzed</span>
          </div>

          <Alert variant="info">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>
              Reorders never bypass safety: current availability, open hours, and your active diet,
              allergen, and budget rules are always revalidated before adding to cart.
            </span>
          </Alert>

          {summary.deliveredOrderCount === 0 && summary.favorites.restaurants.length === 0 && summary.favorites.dishes.length === 0 ? (
            <EmptyState
              icon={<Heart size={26} />}
              title="No order history yet"
              description="Once you complete delivered orders or bookmark favorites, your usuals will appear here automatically."
              action={
                <Link to="/discover" className="btn btn-primary btn-sm">
                  Discover Food
                </Link>
              }
            />
          ) : (
            <>
              {summary.lastDeliveredOrder && (
                <div className="onboard-section">
                  <strong>Last Delivered Order: {summary.lastDeliveredOrder.restaurantName}</strong>
                  <p className="muted" style={{ margin: "0.2rem 0 0.65rem" }}>
                    ₹{paiseToRupees(summary.lastDeliveredOrder.totalAmountPaise)} ·{" "}
                    {summary.lastDeliveredOrder.items.map((i) => `${i.quantity}× ${i.dishName}`).join(", ")}
                  </p>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleReorder()}>
                    <RotateCcw size={14} /> Order Again (Safe Revalidation)
                  </button>
                </div>
              )}

              {summary.frequentDishes.length > 0 && (
                <div style={{ display: "grid", gap: "0.55rem" }}>
                  <strong>Frequently Ordered Dishes</strong>
                  {summary.frequentDishes.slice(0, 5).map((d) => (
                    <div key={d.dishId} className="group-menu-row">
                      <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                        <FoodImage dishName={d.dishName} width={44} height={44} className="genie-cart-item-img" />
                        <div>
                          <strong>{d.dishName}</strong>
                          <div className="muted" style={{ fontSize: "0.82rem" }}>
                            {d.restaurantName} · Ordered {d.orderCount}×
                          </div>
                        </div>
                      </div>
                      <strong>₹{paiseToRupees(d.currentPricePaise)}</strong>
                    </div>
                  ))}
                </div>
              )}

              {summary.favorites.restaurants.length > 0 && (
                <div style={{ display: "grid", gap: "0.45rem" }}>
                  <strong>Saved Favorite Restaurants</strong>
                  <div className="chip-group">
                    {summary.favorites.restaurants.map((r) => (
                      <Link key={r.restaurantId} to={`/restaurants/${encodeURIComponent(r.restaurantId)}`} className="tag-soft">
                        {r.name} ({r.cuisine})
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      <ConfirmDialog
        open={confirmReset}
        title="Reset Preference Memory?"
        message="This clears learned cuisine and dish affinity scoring while keeping your factual order history and receipts intact."
        confirmLabel="Reset Memory"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => void handleReset()}
      />
    </div>
  );
}

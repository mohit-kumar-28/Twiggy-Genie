import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { paiseToRupees, type SupportedLanguage } from "@twiggy-genie/shared";
import { preferencesApi, type PreferenceSettingsView } from "../lib/api";

export function PreferencesPage() {
  const navigate = useNavigate();
  const [settings, setSettings] = useState<PreferenceSettingsView | null>(null);
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof preferencesApi.getSummary>> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      setNotice("Preference memory reset. Historical order records remain preserved.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed.");
    }
  };

  if (!settings) return <p className="muted">Loading preferences...</p>;

  return (
    <div style={{ display: "grid", gap: "1.25rem", maxWidth: 820 }}>
      <div className="card">
        <h1 style={{ marginTop: 0 }}>Food Preferences, Language &amp; Voice</h1>
        {notice && <div className="alert alert-success">{notice}</div>}
        {error && <div className="alert alert-error">{error}</div>}

        <div style={{ display: "grid", gap: "0.75rem", marginTop: "0.75rem" }}>
          <label style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
            <input
              type="checkbox"
              checked={settings.memoryEnabled}
              onChange={(e) => void update({ memoryEnabled: e.target.checked })}
            />
            <span>Enable Preference Memory from delivered orders</span>
          </label>

          <label style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
            <input
              type="checkbox"
              checked={settings.personalizationEnabled}
              onChange={(e) => void update({ personalizationEnabled: e.target.checked })}
            />
            <span>Show Personalized Recommendations</span>
          </label>

          <label style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
            <input
              type="checkbox"
              checked={settings.voiceRepliesEnabled}
              onChange={(e) => void update({ voiceRepliesEnabled: e.target.checked })}
            />
            <span>Enable Spoken Assistant Replies (Voice Output)</span>
          </label>

          <label style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
            <input
              type="checkbox"
              checked={settings.weatherSuggestionsEnabled}
              onChange={(e) => void update({ weatherSuggestionsEnabled: e.target.checked })}
            />
            <span>Enable City-Level Weather Suggestions</span>
          </label>

          <div className="field" style={{ maxWidth: 260 }}>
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
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleReset()}>
              Reset Preference Memory
            </button>
          </div>
        </div>
      </div>

      {summary && summary.memoryEnabled && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Your Order Memory</h2>
          <p className="muted">Delivered personal orders analyzed: {summary.deliveredOrderCount}</p>
          {summary.lastDeliveredOrder && (
            <div style={{ marginBottom: "1rem" }}>
              <strong>Last Delivered Order:</strong> {summary.lastDeliveredOrder.restaurantName} — ₹
              {paiseToRupees(summary.lastDeliveredOrder.totalAmountPaise)}
              <div style={{ marginTop: "0.5rem" }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleReorder()}>
                  Order Again (Safe Revalidation)
                </button>
              </div>
            </div>
          )}
          {summary.frequentDishes.length > 0 && (
            <div>
              <strong>Frequently Ordered Dishes:</strong>
              <ul>
                {summary.frequentDishes.slice(0, 5).map((d) => (
                  <li key={d.dishId}>
                    {d.dishName} ({d.restaurantName}) — {d.orderCount}× · ₹{paiseToRupees(d.currentPricePaise)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

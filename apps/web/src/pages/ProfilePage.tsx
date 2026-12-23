import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { KeyRound, LogOut, MapPin } from "lucide-react";
import {
  ALLERGEN_OPTIONS,
  DIET_OPTIONS,
  SIX_CITIES,
  type Allergen,
  type City,
  type Diet
} from "@twiggy-genie/shared";
import { useAuth } from "../context/AuthContext";
import { ApiClientError } from "../lib/api";

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function ProfilePage() {
  const { auth, updateProfile, logout } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState(auth?.user.name ?? "");
  const [city, setCity] = useState<City>(auth?.profile.city ?? "Bengaluru");
  const [diet, setDiet] = useState<Diet>(auth?.profile.diet ?? "veg");
  const [allergens, setAllergens] = useState<Allergen[]>(auth?.profile.allergens ?? []);
  const [budget, setBudget] = useState(
    auth?.profile.budget != null ? String(auth.profile.budget) : ""
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!auth) return;
    setName(auth.user.name);
    setCity(auth.profile.city);
    setDiet(auth.profile.diet);
    setAllergens(auth.profile.allergens);
    setBudget(auth.profile.budget != null ? String(auth.profile.budget) : "");
  }, [auth]);

  if (!auth) return null;

  const toggleAllergen = (value: Allergen) => {
    setAllergens((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const parsedBudget = budget.trim() === "" ? null : Number(budget);
    if (parsedBudget !== null && (!Number.isFinite(parsedBudget) || parsedBudget < 0)) {
      setError("Budget must be a non-negative number.");
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        name: name.trim(),
        city,
        diet,
        allergens,
        budget: parsedBudget
      });
      setSuccess("Profile preferences saved.");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to save profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <div className="narrow">
      <div className="card">
        <div className="profile-header">
          <div style={{ display: "flex", alignItems: "center", gap: "0.9rem" }}>
            <div className="avatar" aria-hidden="true">
              {getInitials(auth.user.name)}
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: "1.35rem" }}>{auth.user.name}</h1>
              <p className="muted" style={{ margin: 0 }}>
                {auth.user.email ?? "Evaluation User"}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            <Link to="/addresses" className="btn btn-secondary btn-sm">
              <MapPin size={15} />
              <span>Manage Addresses</span>
            </Link>
            <Link to="/settings/tokens" className="btn btn-secondary btn-sm">
              <KeyRound size={15} />
              <span>MCP Tokens</span>
            </Link>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => void handleLogout()}
            >
              <LogOut size={15} />
              <span>Logout</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: "1rem" }}>
            {error}
          </div>
        )}
        {success && (
          <div className="alert alert-success" role="status" style={{ marginBottom: "1rem" }}>
            {success}
          </div>
        )}

        <form className="form-grid" onSubmit={(e) => void handleSubmit(e)}>
          <div className="field">
            <label htmlFor="prof-name">Full Name</label>
            <input
              id="prof-name"
              className="input"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="prof-city">Current City</label>
            <select
              id="prof-city"
              className="select"
              value={city}
              onChange={(e) => setCity(e.target.value as City)}
            >
              {SIX_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Dietary Preference</label>
            <div className="diet-grid">
              {DIET_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`diet-card ${diet === opt.value ? "selected" : ""}`}
                  onClick={() => setDiet(opt.value)}
                  aria-pressed={diet === opt.value}
                >
                  <strong>{opt.label}</strong>
                  <span>{opt.description}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Food Allergens</label>
            <div className="chip-group">
              {ALLERGEN_OPTIONS.map((opt) => {
                const selected = allergens.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    className={`chip ${selected ? "selected" : ""}`}
                    onClick={() => toggleAllergen(opt.value)}
                    aria-pressed={selected}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field">
            <label htmlFor="prof-budget">Default Budget (₹ INR)</label>
            <input
              id="prof-budget"
              className="input"
              type="number"
              min="0"
              step="0.01"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="e.g. 500"
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Saving Changes..." : "Save Changes"}
          </button>
        </form>
      </div>
    </div>
  );
}

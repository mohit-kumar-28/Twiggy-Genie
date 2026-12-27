import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { KeyRound, LogOut, MapPin, ShieldCheck } from "lucide-react";
import {
  ALLERGEN_OPTIONS,
  DIET_OPTIONS,
  SIX_CITIES,
  type Allergen,
  type City,
  type Diet
} from "@twiggy-genie/shared";
import { Alert, Avatar, Badge, Button, Input, Select, ThemeToggle } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { ApiClientError } from "../lib/api";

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

  const isDirty =
    name.trim() !== auth.user.name ||
    city !== auth.profile.city ||
    diet !== auth.profile.diet ||
    (budget.trim() === "" ? null : Number(budget)) !== (auth.profile.budget ?? null) ||
    allergens.slice().sort().join(",") !== auth.profile.allergens.slice().sort().join(",");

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
    <div className="narrow" style={{ display: "grid", gap: "1.25rem" }}>
      <section className="card">
        <div className="profile-header">
          <div style={{ display: "flex", alignItems: "center", gap: "0.9rem" }}>
            <Avatar name={auth.user.name} size="lg" />
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                <h1 style={{ margin: 0, fontSize: "1.4rem" }}>{auth.user.name}</h1>
                {isDirty && <Badge tone="warning">Unsaved edits</Badge>}
              </div>
              <p className="muted" style={{ margin: "0.15rem 0 0", fontSize: "0.9rem" }}>
                {auth.user.email ?? "Evaluation User"} · {auth.profile.city}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            <Link to="/addresses" className="btn btn-secondary btn-sm">
              <MapPin size={15} />
              <span>Addresses</span>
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
          <div style={{ marginBottom: "1rem" }}>
            <Alert variant="error">{error}</Alert>
          </div>
        )}
        {success && (
          <div style={{ marginBottom: "1rem" }}>
            <Alert variant="success">{success}</Alert>
          </div>
        )}

        <form className="form-grid" onSubmit={(e) => void handleSubmit(e)}>
          <div className="onboard-section">
            <div className="onboard-section-head">
              <strong>Identity &amp; Location</strong>
            </div>
            <div className="two-col">
              <Input
                id="prof-name"
                label="Full Name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Select
                id="prof-city"
                label="Current City"
                value={city}
                onChange={(e) => setCity(e.target.value as City)}
              >
                {SIX_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="onboard-section">
            <div className="onboard-section-head">
              <strong>Dietary &amp; Allergen Guardrails</strong>
              <span className="muted" style={{ fontSize: "0.78rem" }}>
                <ShieldCheck size={13} style={{ verticalAlign: "middle" }} /> Enforced on Search, Cart &amp; Genie
              </span>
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

            <div className="field" style={{ marginTop: "0.85rem" }}>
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
          </div>

          <div className="onboard-section">
            <div className="onboard-section-head">
              <strong>Budget &amp; Appearance</strong>
            </div>
            <div className="two-col">
              <Input
                id="prof-budget"
                label="Default Budget (₹ INR)"
                type="number"
                min="0"
                step="0.01"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="e.g. 500"
              />
              <div className="field">
                <label>Display Theme</label>
                <ThemeToggle />
              </div>
            </div>
          </div>

          <Button type="submit" variant="primary" size="lg" loading={saving}>
            {saving ? "Saving Changes..." : "Save Changes"}
          </Button>
        </form>
      </section>
    </div>
  );
}

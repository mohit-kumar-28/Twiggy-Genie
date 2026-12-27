import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, CheckCircle2, MapPin, ShieldCheck, Sparkles, Utensils } from "lucide-react";
import {
  ALLERGEN_OPTIONS,
  CITY_FALLBACK_COORDINATES,
  DIET_OPTIONS,
  SIX_CITIES,
  type Allergen,
  type City,
  type Diet
} from "@twiggy-genie/shared";
import { useAuth } from "../context/AuthContext";
import { ApiClientError, api } from "../lib/api";
import { TwiggyBrand } from "../components/brand/TwiggyLogo";
import { Alert, Button, Input, PasswordInput, Select } from "../components/ui";

const DIET_DESCRIPTIONS: Record<Diet, string> = {
  veg: "100% vegetarian dishes",
  nonveg: "All cuisines including meat & seafood",
  jain: "No onion, garlic, or root vegetables",
  eggetarian: "Vegetarian dishes plus egg preparations"
};

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [city, setCity] = useState<City>("Bengaluru");
  const [diet, setDiet] = useState<Diet>("veg");
  const [allergens, setAllergens] = useState<Allergen[]>([]);
  const [budget, setBudget] = useState("500");
  const [addressLabel, setAddressLabel] = useState("");
  const [addressLine, setAddressLine] = useState("");
  const [activeStep, setActiveStep] = useState<1 | 2 | 3>(1);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const toggleAllergen = (value: Allergen) => {
    setAllergens((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (name.trim().length < 2) {
      setError("Please enter your full name (at least 2 characters).");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    const parsedBudget = budget.trim() === "" ? null : Number(budget);
    if (parsedBudget !== null && (!Number.isFinite(parsedBudget) || parsedBudget < 0)) {
      setError("Default budget must be a non-negative number.");
      return;
    }

    setSubmitting(true);
    try {
      await register({
        name: name.trim(),
        email: email.trim(),
        password,
        city,
        diet,
        allergens,
        budget: parsedBudget
      });

      if (addressLine.trim().length >= 5) {
        try {
          await api.createAddress({
            label: addressLabel.trim() || "Home",
            addressLine: addressLine.trim(),
            city,
            latitude: CITY_FALLBACK_COORDINATES[city].lat,
            longitude: CITY_FALLBACK_COORDINATES[city].lng,
            isDefault: true
          });
        } catch {
          // Non-fatal: profile/account already created cleanly
        }
      }

      navigate("/profile");
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Registration failed. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-split auth-split-wide">
      <aside className="auth-showcase" aria-hidden="true">
        <div className="auth-showcase-img-wrap">
          <img
            src="/images/food/paneer-dish.jpg"
            alt=""
            width={640}
            height={420}
            loading="eager"
          />
        </div>
        <div className="auth-showcase-content">
          <span className="auth-pill">
            <Sparkles size={14} /> Guided Onboarding
          </span>
          <h2>Set your tastes once. Genie remembers.</h2>
          <p>
            Configure your dietary profile, allergen safeguards, default ₹ budget, and home city so
            every search and AI recommendation fits right out of the box.
          </p>
          <ul className="auth-checklist">
            <li><CheckCircle2 size={15} /> Step 1: Account credentials</li>
            <li><CheckCircle2 size={15} /> Step 2: Diet &amp; 7 allergen filters</li>
            <li><CheckCircle2 size={15} /> Step 3: Home city &amp; optional address</li>
          </ul>
        </div>
      </aside>

      <section className="card auth-form-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", marginBottom: "1rem", flexWrap: "wrap" }}>
          <TwiggyBrand variant="full" size="sm" />
          <div className="onboarding-stepper" aria-label="Onboarding steps">
            {[
              { n: 1 as const, label: "Account" },
              { n: 2 as const, label: "Preferences" },
              { n: 3 as const, label: "Location" }
            ].map((s) => (
              <a
                key={s.n}
                href={`#onboard-step-${s.n}`}
                className={`stepper-pill ${activeStep === s.n ? "active" : ""}`}
                onClick={() => setActiveStep(s.n)}
              >
                <span>{s.n}. {s.label}</span>
              </a>
            ))}
          </div>
        </div>

        <h1 style={{ marginTop: 0, marginBottom: "0.3rem" }}>Create your account</h1>
        <p className="muted" style={{ marginTop: 0, marginBottom: "1.25rem" }}>
          Save your dietary preferences, allergens, and default budget in under a minute.
        </p>

        {error && (
          <div style={{ marginBottom: "1rem" }}>
            <Alert variant="error">{error}</Alert>
          </div>
        )}

        <form className="form-grid" onSubmit={(e) => void handleSubmit(e)}>
          {/* Step 1: Account */}
          <div id="onboard-step-1" className="onboard-section" onFocus={() => setActiveStep(1)}>
            <div className="onboard-section-head">
              <span className="onboard-badge">Step 1</span>
              <strong>Account Details</strong>
            </div>

            <div className="two-col">
              <Input
                id="reg-name"
                label="Full Name"
                type="text"
                required
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Rahul Sharma"
              />
              <Input
                id="reg-email"
                label="Email Address"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="rahul@example.com"
              />
            </div>

            <div className="two-col" style={{ marginTop: "0.75rem" }}>
              <PasswordInput
                id="reg-password"
                label="Password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 chars, upper, lower & number"
              />
              <PasswordInput
                id="reg-confirm"
                label="Confirm Password"
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
              />
            </div>
          </div>

          {/* Step 2: Dietary & Allergens */}
          <div id="onboard-step-2" className="onboard-section" onFocus={() => setActiveStep(2)}>
            <div className="onboard-section-head">
              <span className="onboard-badge">Step 2</span>
              <strong><Utensils size={14} style={{ verticalAlign: "text-bottom" }} /> Dietary &amp; Allergen Profile</strong>
            </div>

            <div className="field">
              <span className="field-label-text">Dietary Preference</span>
              <div className="diet-cards-grid">
                {DIET_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={diet === option.value}
                    className={`diet-select-card ${diet === option.value ? "active" : ""}`}
                    onClick={() => {
                      setDiet(option.value);
                      setActiveStep(2);
                    }}
                  >
                    <strong>{option.label}</strong>
                    <span className="muted">{DIET_DESCRIPTIONS[option.value]}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="field" style={{ marginTop: "0.85rem" }}>
              <span className="field-label-text">Excluded Allergens</span>
              <div className="pill-group">
                {ALLERGEN_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={allergens.includes(option.value)}
                    className={`pill ${allergens.includes(option.value) ? "active" : ""}`}
                    onClick={() => {
                      toggleAllergen(option.value);
                      setActiveStep(2);
                    }}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Step 3: City, Budget & Optional Delivery Address */}
          <div id="onboard-step-3" className="onboard-section" onFocus={() => setActiveStep(3)}>
            <div className="onboard-section-head">
              <span className="onboard-badge">Step 3</span>
              <strong><MapPin size={14} style={{ verticalAlign: "text-bottom" }} /> Delivery Location &amp; Budget</strong>
            </div>

            <div className="two-col">
              <Select
                id="reg-city"
                label="Delivery City"
                value={city}
                onChange={(e) => setCity(e.target.value as City)}
              >
                {SIX_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>

              <Input
                id="reg-budget"
                label="Default Budget (₹)"
                type="number"
                min={0}
                step={1}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="500"
              />
            </div>

            <div className="two-col" style={{ marginTop: "0.75rem" }}>
              <Input
                id="reg-addr-label"
                label="Default Address Label (Optional)"
                type="text"
                value={addressLabel}
                onChange={(e) => setAddressLabel(e.target.value)}
                placeholder="Home / Office"
              />
              <Input
                id="reg-addr-line"
                label="Street / Area Address (Optional)"
                type="text"
                value={addressLine}
                onChange={(e) => setAddressLine(e.target.value)}
                placeholder="Indiranagar 100 Feet Road"
              />
            </div>
          </div>

          <div className="onboard-submit-row">
            <span className="muted" style={{ fontSize: "0.82rem", display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
              <ShieldCheck size={15} /> All preferences stay editable anytime.
            </span>
            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={submitting}
              rightIcon={<ArrowRight size={16} />}
            >
              {submitting ? "Creating account..." : "Create Account"}
            </Button>
          </div>
        </form>

        <p className="muted" style={{ marginTop: "1.15rem", marginBottom: 0 }}>
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </section>
    </div>
  );
}

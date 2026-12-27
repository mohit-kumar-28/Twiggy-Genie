import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Lock, ShieldCheck, Sparkles } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { ApiClientError } from "../lib/api";
import { TwiggyBrand } from "../components/brand/TwiggyLogo";
import { Alert, Button, Input, PasswordInput } from "../components/ui";

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      await login({ email: email.trim(), password });
      let hasDraft = false;
      try {
        hasDraft = Boolean(sessionStorage.getItem("twiggy_draft_prompt"));
      } catch {
        hasDraft = false;
      }
      navigate(hasDraft ? "/genie" : "/discover");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Invalid email or password.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-split">
      <aside className="auth-showcase" aria-hidden="true">
        <div className="auth-showcase-img-wrap">
          <img
            src="/images/food/south-indian-dosa.jpg"
            alt=""
            width={640}
            height={420}
            loading="eager"
          />
        </div>
        <div className="auth-showcase-content">
          <span className="auth-pill">
            <Sparkles size={14} /> Six-City Food Assistant
          </span>
          <h2>Your preferences stay with you on every order.</h2>
          <p>
            Signed-in profiles automatically enforce vegetarian, Jain, or eggetarian guardrails,
            allergen filters, and budget limits across discovery, cart, and Genie chat.
          </p>
          <div className="auth-showcase-foot">
            <ShieldCheck size={16} />
            <span>Protected by single-use order confirmation &amp; Argon2id authentication</span>
          </div>
        </div>
      </aside>

      <section className="card auth-form-card">
        <div style={{ marginBottom: "1.25rem" }}>
          <TwiggyBrand variant="full" size="sm" />
        </div>
        <h1 style={{ marginTop: 0, marginBottom: "0.35rem" }}>Welcome back</h1>
        <p className="muted" style={{ marginTop: 0, marginBottom: "1.35rem" }}>
          Sign in to discover restaurants, manage your cart, or chat with Genie.
        </p>

        {error && (
          <div style={{ marginBottom: "1rem" }}>
            <Alert variant="error">{error}</Alert>
          </div>
        )}

        <form className="form-grid" onSubmit={(e) => void handleSubmit(e)}>
          <Input
            id="login-email"
            label="Email Address"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="rahul@example.com"
          />

          <PasswordInput
            id="login-password"
            label="Password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
          />

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            loading={submitting}
            rightIcon={<ArrowRight size={16} />}
          >
            {submitting ? "Signing in..." : "Login"}
          </Button>
        </form>

        <div className="auth-form-footer">
          <p className="muted" style={{ margin: 0 }}>
            New to Twiggy Genie? <Link to="/register">Create an account</Link>
          </p>
          <span className="muted auth-security-note">
            <Lock size={13} aria-hidden="true" /> Cookie-backed secure session
          </span>
        </div>
      </section>
    </div>
  );
}

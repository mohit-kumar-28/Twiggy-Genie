import { Link } from "react-router-dom";
import { ArrowRight, MapPin, ShieldCheck, Sparkles } from "lucide-react";
import { SIX_CITIES } from "@twiggy-genie/shared";
import { useAuth } from "../context/AuthContext";

export function WelcomePage() {
  const { auth } = useAuth();

  return (
    <div>
      <section className="hero">
        <div className="alert alert-info" style={{ width: "fit-content" }}>
          <Sparkles size={16} />
          <span>Six-city AI food ordering assistant — profile &amp; preferences onboarding</span>
        </div>

        <h1>Your cravings, understood.</h1>
        <p>
          Tell Genie what you&apos;re craving, set your budget, and discover food that fits your
          preferences. Save your dietary profile, allergen safeguards, and delivery addresses to get
          started.
        </p>

        <div className="hero-actions">
          {auth ? (
            <>
              <Link to="/discover" className="btn btn-primary">
                <span>Discover Restaurants</span>
                <ArrowRight size={16} />
              </Link>
              <Link to="/profile" className="btn btn-secondary">
                Your Profile
              </Link>
            </>
          ) : (
            <>
              <Link to="/register" className="btn btn-primary">
                <span>Create Account</span>
                <ArrowRight size={16} />
              </Link>
              <Link to="/login" className="btn btn-secondary">
                Login
              </Link>
            </>
          )}
        </div>

        <div className="muted" style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
          <ShieldCheck size={16} />
          <span>
            Strict dietary &amp; allergen guardrails built in. Ordering and chat tools arrive in
            upcoming phases.
          </span>
        </div>
      </section>

      <section style={{ marginTop: "2rem" }}>
        <h2 style={{ fontSize: "1.15rem", marginBottom: "0.5rem" }}>Supported Cities</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Set your home city and delivery addresses across India&apos;s six active hubs.
        </p>
        <div className="cities-grid">
          {SIX_CITIES.map((city) => (
            <div key={city} className="city-card">
              <MapPin size={16} color="#ff6b35" />
              <span>{city}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

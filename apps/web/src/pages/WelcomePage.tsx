import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wallet
} from "lucide-react";
import { SIX_CITIES } from "@twiggy-genie/shared";
import { useAuth } from "../context/AuthContext";
import { DISCOVER_CATEGORIES } from "../lib/foodImageResolver";
import { TwiggyBrand } from "../components/brand/TwiggyLogo";

const DRAFT_PROMPT_KEY = "twiggy_draft_prompt";

const SAMPLE_PROMPTS = [
  "Something spicy, vegetarian and under ₹300",
  "Jain dinner delivered within 30 minutes",
  "Peanut-free paneer dishes in Bengaluru"
];

export function WelcomePage() {
  const { auth } = useAuth();
  const navigate = useNavigate();
  const [draftPrompt, setDraftPrompt] = useState("");
  const railRef = useRef<HTMLDivElement>(null);

  const handlePromptSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = draftPrompt.trim() || SAMPLE_PROMPTS[0];
    try {
      sessionStorage.setItem(DRAFT_PROMPT_KEY, cleaned);
    } catch {
      // Ignore restricted storage
    }
    if (auth) {
      navigate("/genie");
    } else {
      navigate("/login");
    }
  };

  const scrollCategories = (dir: -1 | 1) => {
    railRef.current?.scrollBy({ left: dir * 320, behavior: "smooth" });
  };

  return (
    <div className="landing-wrap">
      {/* Hero Section */}
      <section className="landing-hero">
        <div className="landing-hero-inner">
          <div className="landing-hero-copy">
            <div className="landing-eyebrow">
              <Sparkles size={15} aria-hidden="true" />
              <span>AI Food Assistant · 6 Cities · 3,000 Verified Dishes</span>
            </div>

            <h1>Hungry? Just ask Genie.</h1>
            <p className="landing-lead">
              Your cravings, understood. Find food that fits your cravings, budget and dietary
              needs. Tell Genie what you want and let it help you order safely.
            </p>

            <div className="hero-actions">
              {auth ? (
                <>
                  <Link to="/discover" className="btn btn-primary btn-lg">
                    <span>Explore Restaurants</span>
                    <ArrowRight size={17} />
                  </Link>
                  <Link to="/genie" className="btn btn-secondary btn-lg">
                    <Sparkles size={17} />
                    <span>Open Genie Chat</span>
                  </Link>
                </>
              ) : (
                <>
                  <Link to="/register" className="btn btn-primary btn-lg" data-testid="hero-get-started">
                    <span>Get started</span>
                    <ArrowRight size={17} />
                  </Link>
                  <a href="#how-it-works" className="btn btn-secondary btn-lg">
                    <span>Explore how it works</span>
                  </a>
                </>
              )}
            </div>

            {/* Interactive Draft Prompt */}
            <form className="landing-prompt-box" onSubmit={handlePromptSubmit}>
              <label htmlFor="landing-draft-prompt" className="sr-only">
                Try an example food request
              </label>
              <input
                id="landing-draft-prompt"
                type="text"
                className="landing-prompt-desktop-ph"
                value={draftPrompt}
                onChange={(e) => setDraftPrompt(e.target.value)}
                placeholder="Try something spicy and vegetarian under ₹300"
              />
              <button type="submit" className="btn btn-primary btn-sm landing-prompt-submit">
                <span>Ask Genie</span>
                <ArrowRight size={15} />
              </button>
            </form>

            <div className="landing-sample-chips">
              {SAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  className="chip"
                  onClick={() => setDraftPrompt(sample)}
                >
                  {sample}
                </button>
              ))}
            </div>

            <div className="landing-trust-strip">
              <span><ShieldCheck size={15} aria-hidden="true" /> Dietary profiles</span>
              <span><ShieldAlert size={15} aria-hidden="true" /> Allergen filters</span>
              <span><Wallet size={15} aria-hidden="true" /> Budget guardrails</span>
              <span><Clock size={15} aria-hidden="true" /> Explicit confirmation</span>
            </div>
          </div>

          <div className="landing-hero-visual">
            <div className="landing-photo-frame">
              <img
                src="/images/food/hero-feast.jpg"
                alt="Warm spread of biryani, paneer curry, naan, and crispy dosa"
                width={640}
                height={420}
                loading="eager"
                fetchPriority="high"
              />
              <div className="landing-demo-card" aria-label="See Genie in action">
                <div className="landing-demo-label">
                  <Sparkles size={13} aria-hidden="true" />
                  <span>See Genie in action</span>
                </div>
                <div className="landing-demo-user">
                  “Something spicy, vegetarian and under ₹300.”
                </div>
                <div className="landing-demo-bot">
                  “I&apos;ll check open kitchens matching vegetarian safety, spice heat, and your
                  budget before anything is added to your cart.”
                </div>
                <div className="landing-demo-tags">
                  <span className="tag-soft">Vegetarian</span>
                  <span className="tag-soft">Allergen-checked</span>
                  <span className="tag-soft">Under ₹300</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Food Categories Carousel */}
      <section id="categories" className="landing-section container">
        <div className="section-head">
          <div>
            <h2 className="section-title">Explore your favorite food</h2>
            <p className="section-subtitle">
              Fresh dishes from 120 open kitchens across South Indian, North Indian, Biryani,
              Chinese, Street Food, Healthy, Desserts, and Seafood.
            </p>
          </div>
          <div className="carousel-arrows">
            <button
              type="button"
              className="ui-icon-btn ui-icon-btn-secondary"
              onClick={() => scrollCategories(-1)}
              aria-label="Scroll categories left"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              className="ui-icon-btn ui-icon-btn-secondary"
              onClick={() => scrollCategories(1)}
              aria-label="Scroll categories right"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>

        <div ref={railRef} className="category-rail" data-testid="landing-category-carousel">
          {DISCOVER_CATEGORIES.map((cat) => (
            <Link
              key={cat.id}
              to={
                auth
                  ? `/discover?${cat.filterType === "cuisine" ? `cuisine=${encodeURIComponent(cat.filterValue)}` : `query=${encodeURIComponent(cat.filterValue)}`}`
                  : "/register"
              }
              className="category-tile"
            >
              <div className="category-tile-img">
                <img src={cat.imageSrc} alt={cat.label} width={140} height={140} loading="lazy" />
              </div>
              <strong className="category-tile-title">{cat.label}</strong>
              <span className="muted category-tile-sub">{cat.subtitle}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="landing-section landing-section-alt">
        <div className="container">
          <div className="section-head">
            <div>
              <h2 className="section-title">How Twiggy Genie Works</h2>
              <p className="section-subtitle">
                Every recommendation, cart update, and order confirmation stays grounded in backend
                checks—never unchecked guesses.
              </p>
            </div>
          </div>

          <div className="steps-grid">
            <article className="card step-card">
              <span className="step-num">01</span>
              <div className="step-icon"><MessageSquare size={22} /></div>
              <h3>Tell Genie what you want</h3>
              <p className="muted">
                Search or speak naturally in English or Hinglish with constraints for diet, spice
                heat, delivery ETA, and budget.
              </p>
            </article>

            <article className="card step-card">
              <span className="step-num">02</span>
              <div className="step-icon"><Sparkles size={22} /></div>
              <h3>Review verified recommendations</h3>
              <p className="muted">
                Genie queries open restaurants via authenticated MCP tools, filtering allergens and
                enforcing your strictest budget limit automatically.
              </p>
            </article>

            <article className="card step-card">
              <span className="step-num">03</span>
              <div className="step-icon"><ShieldCheck size={22} /></div>
              <h3>Confirm and track your order</h3>
              <p className="muted">
                Review an authoritative ₹ preview (with extra approval above ₹2,000), confirm once
                ready, and track live simulator progress.
              </p>
            </article>
          </div>

          <div className="card safety-note-card">
            <ShieldCheck size={20} style={{ flexShrink: 0, color: "var(--color-success)" }} />
            <p style={{ margin: 0, fontSize: "0.9rem" }}>
              <strong>Transparent Safety Policy:</strong> Saved dietary profiles (`veg`, `nonveg`,
              `jain`, `eggetarian`) and excluded allergens help filter incompatible dishes and
              reject unsafe additions on the server, though automated allergen tags should not
              replace medical advice for severe anaphylaxis.
            </p>
          </div>
        </div>
      </section>

      {/* Supported Cities */}
      <section id="cities" className="landing-section container">
        <div className="section-head">
          <div>
            <h2 className="section-title">Delivering Across Six Indian Cities</h2>
            <p className="section-subtitle">
              20 curated partner kitchens and 500 dishes in each active hub—including overnight
              menus and Haversine ETA calculations.
            </p>
          </div>
        </div>

        <div className="cities-grid">
          {SIX_CITIES.map((city) => (
            <div key={city} className="city-card">
              <MapPin size={18} style={{ color: "var(--color-accent-text)" }} aria-hidden="true" />
              <div>
                <strong>{city}</strong>
                <span className="muted" style={{ display: "block", fontSize: "0.8rem" }}>
                  20 kitchens · 500 dishes
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Final CTA */}
      <section className="landing-section container">
        <div className="landing-cta-banner">
          <div>
            <h2>Ready for safer, smarter ordering?</h2>
            <p>
              Set up your dietary preferences and budget once, then browse or chat with Genie across
              all six cities.
            </p>
          </div>
          <div className="hero-actions" style={{ margin: 0 }}>
            <Link to={auth ? "/genie" : "/register"} className="btn btn-primary btn-lg">
              <span>{auth ? "Ask Genie Now" : "Create Free Account"}</span>
              <ArrowRight size={17} />
            </Link>
            {!auth && (
              <Link to="/login" className="btn btn-secondary btn-lg">
                Sign In
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="landing-footer">
        <div className="container landing-footer-inner">
          <div>
            <TwiggyBrand variant="full" size="sm" />
            <p className="muted" style={{ maxWidth: 340, marginTop: "0.65rem", fontSize: "0.86rem" }}>
              Conversational food ordering built with strict server-side pricing, dietary checks,
              and Model Context Protocol tools.
            </p>
          </div>
          <nav className="footer-links" aria-label="Footer navigation">
            <Link to="/discover">Discover</Link>
            <Link to="/genie">Ask Genie</Link>
            <a href="#how-it-works">How it works</a>
            <Link to="/login">Login</Link>
            <Link to="/register">Register</Link>
            <Link to="/settings/tokens">MCP Integration</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

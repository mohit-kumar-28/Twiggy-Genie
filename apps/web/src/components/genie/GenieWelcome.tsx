import { Clock, Flame, Heart, MapPin, RotateCcw, ShieldCheck, Tag, Wallet } from "lucide-react";
import type { Diet } from "@twiggy-genie/shared";
import { TwiggyLogoMark } from "../brand/TwiggyLogo";

interface GenieWelcomeProps {
  userName: string;
  city: string;
  diet: Diet;
  allergens: string[];
  budget: number | null;
  onSelectPrompt: (prompt: string) => void;
}

export function GenieWelcome({
  userName,
  city,
  diet,
  allergens,
  budget,
  onSelectPrompt
}: GenieWelcomeProps) {
  const firstName = userName.split(" ")[0] || "there";

  const prompts = [
    {
      icon: Flame,
      text:
        budget !== null && budget < 300
          ? `Find tasty vegetarian food under ₹${budget}`
          : "Find spicy vegetarian food under ₹300"
    },
    {
      icon: Clock,
      text: "Show me something ready in 30 minutes"
    },
    {
      icon: ShieldCheck,
      text: diet === "jain" ? "Find a Jain-friendly dinner" : "Find a Jain-friendly dinner"
    },
    {
      icon: Heart,
      text:
        allergens.includes("peanut")
          ? "Suggest something without peanuts"
          : "Suggest something without allergens"
    },
    {
      icon: RotateCcw,
      text: "Help me reorder my usual meal"
    },
    {
      icon: Tag,
      text: "Show me the cheapest available option"
    }
  ];

  return (
    <div className="genie-welcome" data-testid="genie-welcome">
      <div className="genie-welcome-emblem" aria-hidden="true">
        <TwiggyLogoMark size={44} />
      </div>

      <h1 style={{ margin: 0, fontSize: "clamp(1.45rem, 2.5vw, 1.85rem)" }}>
        What are you craving today?
      </h1>
      <p className="muted" style={{ margin: "0.3rem 0 0.85rem", maxWidth: "46ch", fontSize: "0.95rem" }}>
        Hi {firstName}, what are you craving? Tell Genie your budget, spice preference, or delivery
        window—everything stays filtered by your saved profile.
      </p>

      <div className="genie-profile-pills">
        <span className="tag-soft">
          <MapPin size={12} aria-hidden="true" /> {city}
        </span>
        <span className="tag-soft">Diet: {diet}</span>
        {allergens.length > 0 && (
          <span className="tag-soft">
            Excluding: {allergens.map((a) => a.replace(/_/g, " ")).join(", ")}
          </span>
        )}
        {budget !== null && (
          <span className="tag-soft">
            <Wallet size={12} aria-hidden="true" /> Budget: ₹{budget}
          </span>
        )}
      </div>

      <div className="genie-prompt-grid">
        {prompts.map((p) => {
          const Icon = p.icon;
          return (
            <button
              key={p.text}
              type="button"
              className="genie-prompt-card"
              onClick={() => onSelectPrompt(p.text)}
            >
              <span className="genie-prompt-icon" aria-hidden="true">
                <Icon size={15} />
              </span>
              <span>{p.text}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

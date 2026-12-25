import { MapPin, Sparkles, Wallet } from "lucide-react";
import type { Diet } from "@twiggy-genie/shared";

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

  const prompts: string[] = [
    budget !== null && budget < 300
      ? `Something tasty under ₹${budget}`
      : "Something spicy under ₹300",
    diet === "jain"
      ? "Show Jain-friendly options"
      : diet === "eggetarian"
        ? "Quick eggetarian or veg lunch"
        : "Find me a quick vegetarian lunch",
    allergens.includes("peanut")
      ? "Something mild without peanuts"
      : "What's available within 25 minutes?",
    "Help me choose dinner"
  ];

  return (
    <div className="genie-welcome" data-testid="genie-welcome">
      <div className="genie-welcome-icon" aria-hidden="true">
        <Sparkles size={24} />
      </div>
      <h1 style={{ margin: 0, fontSize: "1.6rem" }}>
        Hi {firstName}, what are you craving?
      </h1>
      <p className="muted" style={{ margin: "0.35rem 0 0.85rem", maxWidth: "46ch" }}>
        Tell me what you&apos;d like to eat, your budget, spice level, or how quickly you need it.
      </p>

      <div className="genie-profile-pills">
        <span className="tag-soft">
          <MapPin size={12} style={{ verticalAlign: "middle" }} /> {city}
        </span>
        <span className="tag-soft">Diet: {diet}</span>
        {allergens.length > 0 && (
          <span className="tag-soft">Excluding: {allergens.join(", ")}</span>
        )}
        {budget !== null && (
          <span className="tag-soft">
            <Wallet size={12} style={{ verticalAlign: "middle" }} /> Budget: ₹{budget}
          </span>
        )}
      </div>

      <div className="genie-prompt-grid">
        {prompts.map((p) => (
          <button
            key={p}
            type="button"
            className="genie-prompt-card"
            onClick={() => onSelectPrompt(p)}
          >
            {p}
          </button>
        ))}
      </div>
    </div>
  );
}

import { useState, type ImgHTMLAttributes } from "react";
import { Flame, Minus, Moon, Monitor, Plus, Star, Sun, Trash2 } from "lucide-react";
import { paiseToRupees } from "@twiggy-genie/shared";
import { useTheme, type ThemePreference } from "../../context/ThemeContext";
import { resolveFoodImage, type FoodImageInput } from "../../lib/foodImageResolver";

export function QuantitySelector({
  quantity,
  onDecrease,
  onIncrease,
  disabled = false,
  minZeroRemoves = true,
  itemName = "item"
}: {
  quantity: number;
  onDecrease: () => void;
  onIncrease: () => void;
  disabled?: boolean;
  minZeroRemoves?: boolean;
  itemName?: string;
}) {
  return (
    <div className="qty-control ui-qty-selector" role="group" aria-label={`Quantity for ${itemName}`}>
      <button
        type="button"
        onClick={onDecrease}
        disabled={disabled}
        aria-label={quantity <= 1 && minZeroRemoves ? `Remove ${itemName}` : `Decrease quantity of ${itemName}`}
      >
        {quantity <= 1 && minZeroRemoves ? <Trash2 size={13} /> : <Minus size={13} />}
      </button>
      <span aria-live="polite" className="ui-qty-val">
        {quantity}
      </span>
      <button
        type="button"
        onClick={onIncrease}
        disabled={disabled}
        aria-label={`Increase quantity of ${itemName}`}
      >
        <Plus size={13} />
      </button>
    </div>
  );
}

export function PriceDisplay({
  paise,
  rupees,
  size = "md",
  emphasis = false
}: {
  paise?: number;
  rupees?: number;
  size?: "sm" | "md" | "lg";
  emphasis?: boolean;
}) {
  const val =
    typeof paise === "number"
      ? paiseToRupees(paise)
      : typeof rupees === "number"
        ? rupees
        : 0;
  return (
    <span className={`ui-price ui-price-${size} ${emphasis ? "ui-price-emphasis" : ""}`}>
      ₹{val.toLocaleString("en-IN")}
    </span>
  );
}

export function RatingBadge({ rating }: { rating: number }) {
  return (
    <span className="rating-pill" aria-label={`Rated ${rating.toFixed(1)} out of 5`}>
      <Star size={12} fill="currentColor" aria-hidden="true" />
      <span>{rating.toFixed(1)}</span>
    </span>
  );
}

export function DietBadge({
  vegType,
  jainFriendly
}: {
  vegType: string;
  jainFriendly?: boolean;
}) {
  const normalized = vegType === "veg" ? "veg" : vegType === "egg" ? "egg" : "nonveg";
  const label = normalized === "veg" ? "Veg" : normalized === "egg" ? "Egg" : "Non-veg";

  return (
    <span className="ui-diet-group">
      <span className={`ui-diet-pill ui-diet-${normalized}`}>
        <span className={`veg-dot ${normalized}`} aria-hidden="true" />
        <span>{label}</span>
      </span>
      {jainFriendly && <span className="ui-badge ui-badge-success">Jain</span>}
    </span>
  );
}

export function AllergenBadge({ allergens }: { allergens: readonly string[] }) {
  if (!allergens || allergens.length === 0) return null;
  return (
    <span className="ui-allergen-text">
      Contains: {allergens.map((a) => a.replace(/_/g, " ")).join(", ")}
    </span>
  );
}

export function SpiceIndicator({ level, label }: { level: number; label?: string }) {
  if (level <= 0) {
    return <span className="ui-spice ui-spice-mild">{label ? `${label} (0/5)` : "Mild (0/5)"}</span>;
  }
  return (
    <span className="ui-spice" aria-label={`Spice level ${level} out of 5`}>
      <Flame size={12} aria-hidden="true" />
      <span>{label ? `${label} (${level}/5)` : `Spice ${level}/5`}</span>
    </span>
  );
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { preference, resolvedTheme, setTheme, toggleTheme } = useTheme();

  if (compact) {
    return (
      <button
        type="button"
        className="ui-icon-btn ui-icon-btn-secondary"
        onClick={toggleTheme}
        aria-label={resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        data-testid="theme-toggle-button"
      >
        {resolvedTheme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
      </button>
    );
  }

  const options: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "System", icon: Monitor }
  ];

  return (
    <div className="ui-theme-segmented" role="group" aria-label="Theme preference">
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = preference === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            className={`ui-theme-opt ${active ? "active" : ""}`}
            aria-pressed={active}
            onClick={() => setTheme(opt.value)}
            data-testid={`theme-opt-${opt.value}`}
          >
            <Icon size={14} aria-hidden="true" />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function FoodImage({
  dishName,
  category,
  cuisine,
  vegType,
  jainFriendly,
  knownAllergens,
  avoidAllergens,
  className = "",
  width,
  height,
  alt,
  loading = "lazy",
  ...rest
}: FoodImageInput & { alt?: string } & Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "alt">) {
  const resolved = resolveFoodImage({
    dishName,
    category,
    cuisine,
    vegType,
    jainFriendly,
    knownAllergens,
    avoidAllergens
  });
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = failedSrc === resolved.src ? resolved.fallbackSrc : resolved.src;

  return (
    <img
      src={src}
      alt={alt ?? resolved.alt}
      width={width}
      height={height}
      loading={loading}
      decoding="async"
      className={`ui-food-img ${className}`.trim()}
      onError={() => setFailedSrc(resolved.src)}
      {...rest}
    />
  );
}

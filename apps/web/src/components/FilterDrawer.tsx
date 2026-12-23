import { useEffect, useState } from "react";
import { ShieldAlert, SlidersHorizontal, X } from "lucide-react";
import {
  ALLERGEN_OPTIONS,
  DIET_OPTIONS,
  SORT_BY_OPTIONS,
  SPICE_LEVEL_LABELS,
  type Allergen,
  type Diet,
  type SortBy
} from "@twiggy-genie/shared";

export interface DiscoveryFilterState {
  cuisine: string;
  diet: Diet | "";
  excludeAllergens: Allergen[];
  minPrice: string;
  maxPrice: string;
  minRating: string;
  minSpice: string;
  maxSpice: string;
  maxEta: string;
  maxDistanceKm: string;
  openOnly: boolean;
  sortBy: SortBy;
}

interface FilterDrawerProps {
  open: boolean;
  onClose: () => void;
  cuisines: string[];
  savedDiet: Diet;
  savedAllergens: Allergen[];
  filters: DiscoveryFilterState;
  onApply: (next: DiscoveryFilterState) => void;
  onReset: () => void;
}

export function FilterDrawer({
  open,
  onClose,
  cuisines,
  savedDiet,
  savedAllergens,
  filters,
  onApply,
  onReset
}: FilterDrawerProps) {
  const [draft, setDraft] = useState<DiscoveryFilterState>(filters);

  useEffect(() => {
    setDraft(filters);
  }, [filters, open]);

  if (!open) return null;

  const toggleExtraAllergen = (allergen: Allergen) => {
    if (savedAllergens.includes(allergen)) return;
    setDraft((prev) => ({
      ...prev,
      excludeAllergens: prev.excludeAllergens.includes(allergen)
        ? prev.excludeAllergens.filter((a) => a !== allergen)
        : [...prev.excludeAllergens, allergen]
    }));
  };

  return (
    <div className="drawer-backdrop" role="dialog" aria-modal="true" aria-label="Advanced filters">
      <div className="drawer-panel">
        <div className="drawer-header">
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <SlidersHorizontal size={18} />
            <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Filters &amp; Sorting</h2>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            aria-label="Close filters"
          >
            <X size={16} />
          </button>
        </div>

        <div className="drawer-body form-grid">
          <div className="alert alert-info">
            <ShieldAlert size={16} />
            <div>
              <strong>Saved safety preferences (always active):</strong>{" "}
              <span>Diet: {savedDiet}</span>
              {savedAllergens.length > 0 && (
                <span> · Excluded allergens: {savedAllergens.join(", ")}</span>
              )}
              <div className="muted" style={{ fontSize: "0.78rem", marginTop: "0.2rem" }}>
                Update saved allergies from your Profile page.
              </div>
            </div>
          </div>

          <div className="field">
            <label htmlFor="flt-sort">Sort By</label>
            <select
              id="flt-sort"
              className="select"
              value={draft.sortBy}
              onChange={(e) => setDraft({ ...draft, sortBy: e.target.value as SortBy })}
            >
              {SORT_BY_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === "deliveryTime"
                    ? "Delivery Time"
                    : opt === "spiceLevel"
                      ? "Spice Level"
                      : opt.charAt(0).toUpperCase() + opt.slice(1)}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="flt-cuisine">Cuisine</label>
            <select
              id="flt-cuisine"
              className="select"
              value={draft.cuisine}
              onChange={(e) => setDraft({ ...draft, cuisine: e.target.value })}
            >
              <option value="">All Cuisines</option>
              {cuisines.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="flt-diet">Additional Dietary Narrowing</label>
            <select
              id="flt-diet"
              className="select"
              value={draft.diet}
              onChange={(e) => setDraft({ ...draft, diet: e.target.value as Diet | "" })}
            >
              <option value="">Use Saved Profile ({savedDiet})</option>
              {DIET_OPTIONS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Additional Allergen Exclusions</label>
            <div className="chip-group">
              {ALLERGEN_OPTIONS.map((opt) => {
                const isSaved = savedAllergens.includes(opt.value);
                const selected = isSaved || draft.excludeAllergens.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={isSaved}
                    className={`chip ${selected ? "selected" : ""}`}
                    onClick={() => toggleExtraAllergen(opt.value)}
                    title={isSaved ? "Saved in profile" : undefined}
                  >
                    {opt.label}
                    {isSaved ? " (Saved)" : ""}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
            <div className="field">
              <label htmlFor="flt-min-price">Min Price (₹)</label>
              <input
                id="flt-min-price"
                className="input"
                type="number"
                min="0"
                value={draft.minPrice}
                onChange={(e) => setDraft({ ...draft, minPrice: e.target.value })}
                placeholder="0"
              />
            </div>
            <div className="field">
              <label htmlFor="flt-max-price">Max Price (₹)</label>
              <input
                id="flt-max-price"
                className="input"
                type="number"
                min="0"
                value={draft.maxPrice}
                onChange={(e) => setDraft({ ...draft, maxPrice: e.target.value })}
                placeholder="500"
              />
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
            <div className="field">
              <label htmlFor="flt-min-spice">Min Spice</label>
              <select
                id="flt-min-spice"
                className="select"
                value={draft.minSpice}
                onChange={(e) => setDraft({ ...draft, minSpice: e.target.value })}
              >
                <option value="">Any</option>
                {[0, 1, 2, 3, 4, 5].map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl} — {SPICE_LEVEL_LABELS[lvl]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="flt-max-spice">Max Spice</label>
              <select
                id="flt-max-spice"
                className="select"
                value={draft.maxSpice}
                onChange={(e) => setDraft({ ...draft, maxSpice: e.target.value })}
              >
                <option value="">Any</option>
                {[0, 1, 2, 3, 4, 5].map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl} — {SPICE_LEVEL_LABELS[lvl]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
            <div className="field">
              <label htmlFor="flt-max-eta">Max ETA (min)</label>
              <input
                id="flt-max-eta"
                className="input"
                type="number"
                min="1"
                value={draft.maxEta}
                onChange={(e) => setDraft({ ...draft, maxEta: e.target.value })}
                placeholder="e.g. 30"
              />
            </div>
            <div className="field">
              <label htmlFor="flt-min-rating">Min Rating</label>
              <input
                id="flt-min-rating"
                className="input"
                type="number"
                min="0"
                max="5"
                step="0.1"
                value={draft.minRating}
                onChange={(e) => setDraft({ ...draft, minRating: e.target.value })}
                placeholder="e.g. 4.0"
              />
            </div>
          </div>

          <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.9rem" }}>
            <input
              type="checkbox"
              checked={draft.openOnly}
              onChange={(e) => setDraft({ ...draft, openOnly: e.target.checked })}
            />
            <span>Show currently open restaurants only</span>
          </label>
        </div>

        <div className="drawer-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              onReset();
              onClose();
            }}
          >
            Reset Optional Filters
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onApply(draft);
              onClose();
            }}
          >
            Apply Filters
          </button>
        </div>
      </div>
    </div>
  );
}

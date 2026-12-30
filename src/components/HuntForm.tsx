import { formatRupees } from "../lib/hunt";
import type { CategoryChoice, DietChoice, HuntFilters } from "../types";

const CATEGORIES: { id: CategoryChoice; label: string }[] = [
  { id: "all", label: "Anything" },
  { id: "cafe", label: "Café" },
  { id: "restaurant", label: "Restaurant" },
  { id: "biriyani", label: "Biriyani / Mandhi" },
  { id: "bar", label: "Bar / pub" },
  { id: "activity", label: "Activity" },
  { id: "streetfood", label: "Street food" },
  { id: "dessert", label: "Ice cream & dessert" },
];

const DIETS: { id: DietChoice; label: string }[] = [
  { id: "any", label: "No preference" },
  { id: "veg", label: "Veg" },
  { id: "nonveg", label: "Non-veg" },
];

const RADII = [1, 3, 5, 7, 10];
const BUDGET_PRESETS = [500, 1000, 2000, 3000];

interface HuntFormProps {
  filters: HuntFilters;
  locationText: string;
  locationHint: string | null;
  locationError: string | null;
  coordsLabel: string;
  locating: boolean;
  resolving: boolean;
  submitting: boolean;
  onChange: (next: HuntFilters) => void;
  onLocationChange: (text: string) => void;
  onUseGps: () => void;
  onSubmit: () => void;
}

export function HuntForm({
  filters,
  locationText,
  locationHint,
  locationError,
  coordsLabel,
  locating,
  resolving,
  submitting,
  onChange,
  onLocationChange,
  onUseGps,
  onSubmit,
}: HuntFormProps) {
  const perHead = filters.budget / Math.max(1, filters.people);
  const update = <K extends keyof HuntFilters>(key: K, value: HuntFilters[K]) =>
    onChange({ ...filters, [key]: value });

  return (
    <form
      className="form-card"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <fieldset className="field">
        <legend>
          <span className="step">1</span> Where are you starting from?
        </legend>
        <div className="loc-row">
          <input
            className="text-input"
            type="text"
            placeholder="e.g. Anna Nagar, Chennai"
            value={locationText}
            onChange={(event) => onLocationChange(event.target.value)}
            aria-label="Area, city or landmark you are starting from"
            autoComplete="off"
            spellCheck={false}
          />
          <button className="btn btn-outline" type="button" onClick={onUseGps} disabled={locating}>
            {locating ? "Locating…" : "Use GPS"}
          </button>
        </div>
        <p className="field-note">
          {resolving
            ? "Finding that place…"
            : coordsLabel
              ? `Measuring distances from ${coordsLabel}.`
              : "Type an area, city or landmark. Any place works, and distances are measured from that exact point."}
        </p>
        {locationHint && <p className="form-hint">{locationHint}</p>}
        {locationError && <p className="form-error">{locationError}</p>}
      </fieldset>

      <fieldset className="field">
        <legend>
          <span className="step">2</span> What&apos;s the budget for the group?
        </legend>
        <div className="money-input">
          <span className="rupee">₹</span>
          <input
            type="number"
            min={100}
            max={100000}
            step={50}
            value={filters.budget}
            onChange={(event) => update("budget", Number(event.target.value) || 0)}
            aria-label="Budget in rupees for the whole group"
          />
          {filters.people > 0 && <span className="per-head">{formatRupees(perHead)} each</span>}
        </div>
        <div className="chip-row">
          {BUDGET_PRESETS.map((preset) => (
            <button
              type="button"
              key={preset}
              className={`chip chip-sm ${filters.budget === preset ? "chip-on" : ""}`}
              onClick={() => update("budget", preset)}
            >
              {formatRupees(preset)}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>
          <span className="step">3</span> How many people?
        </legend>
        <div className="stepper">
          <button
            type="button"
            className="stepper-btn"
            onClick={() => update("people", Math.max(1, filters.people - 1))}
            aria-label="One fewer person"
          >
            −
          </button>
          <div className="stepper-value">
            <strong>{filters.people}</strong>
            <span>{filters.people === 1 ? "person" : "people"}</span>
          </div>
          <button
            type="button"
            className="stepper-btn"
            onClick={() => update("people", Math.min(30, filters.people + 1))}
            aria-label="One more person"
          >
            +
          </button>
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>
          <span className="step">4</span> What kind of place?
        </legend>
        <div className="chip-row">
          {CATEGORIES.map((category) => (
            <button
              type="button"
              key={category.id}
              className={`chip ${filters.category === category.id ? "chip-on" : ""}`}
              onClick={() => update("category", category.id)}
            >
              {category.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>
          <span className="step">5</span> Food preference?
        </legend>
        <div className="segment">
          {DIETS.map((diet) => (
            <button
              type="button"
              key={diet.id}
              className={`segment-btn ${filters.diet === diet.id ? "segment-on" : ""}`}
              onClick={() => update("diet", diet.id)}
            >
              {diet.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>
          <span className="step">6</span> How far will you travel?
        </legend>
        <div className="chip-row">
          {RADII.map((radius) => (
            <button
              type="button"
              key={radius}
              className={`chip chip-sm ${filters.radiusKm === radius ? "chip-on" : ""}`}
              onClick={() => update("radiusKm", radius)}
            >
              {radius} km
            </button>
          ))}
        </div>
      </fieldset>

      <button className="btn btn-accent btn-submit" type="submit" disabled={submitting || resolving}>
        {submitting ? "Scouting places…" : "Scout places"}
      </button>
    </form>
  );
}

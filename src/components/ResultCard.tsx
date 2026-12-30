import { formatDistance, formatRupees, mapsDirectionsUrl, mapsPlaceUrl } from "../lib/hunt";
import type { Coords, ScoredPlace } from "../types";

const DIET_BADGE: Record<string, { label: string; className: string }> = {
  veg: { label: "Veg", className: "badge-veg" },
  nonveg: { label: "Non-veg", className: "badge-nonveg" },
  both: { label: "Veg + non-veg", className: "badge-both" },
};

const CATEGORY_BADGE: Record<string, string> = {
  cafe: "Café",
  bar: "Bar",
  restaurant: "Restaurant",
  biriyani: "Biriyani / Mandhi",
  activity: "Activity",
  streetfood: "Street food",
  dessert: "Ice cream / dessert",
};

interface ResultCardProps {
  item: ScoredPlace;
  index: number;
  origin: Coords;
  onOpenMap: (item: ScoredPlace) => void;
}

export function ResultCard({ item, index, origin, onOpenMap }: ResultCardProps) {
  const { place } = item;
  const diet = DIET_BADGE[place.diet] ?? DIET_BADGE.both;
  const estimated = Boolean(place.estimated);

  return (
    <article className="card" style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}>
      <div className="card-top">
        <div className="card-emoji" aria-hidden="true">
          {place.emoji}
        </div>
        <div className="card-heading">
          <h3>{place.name}</h3>
          <p className="card-area">
            {place.area ? `${place.area} · ` : ""}
            {estimated ? place.openTill : `open till ${place.openTill}`}
          </p>
        </div>
        <div
          className={`rating${estimated ? " rating-live" : ""}`}
          title={
            estimated
              ? "Name and location from OpenStreetMap; menu price estimated"
              : "Listed sample rating"
          }
        >
          {estimated ? "OSM" : `★ ${place.rating.toFixed(1)}`}
        </div>
      </div>

      <p className="card-signature">{place.signature}</p>

      <div className="card-badges">
        <span className="badge badge-type">{CATEGORY_BADGE[place.category] ?? place.category}</span>
        <span className={`badge ${diet.className}`}>{diet.label}</span>
        <span className="badge">{formatDistance(item.distanceKm)} away</span>
        <span className="badge badge-match" title="How well this place fits your budget, distance and food choice">
          {Math.round(item.score)}% fit
        </span>
      </div>

      <div className="card-price">
        <div>
          <span className="price-main">
            {place.pricePerPerson === 0
              ? "Free"
              : `${estimated ? "~" : ""}${formatRupees(place.pricePerPerson)}`}
            {place.pricePerPerson > 0 && <span className="price-unit"> each</span>}
          </span>
          <span className="price-total">
            {place.pricePerPerson === 0
              ? "No entry cost"
              : `${estimated ? "Roughly " : "About "}${formatRupees(item.totalForGroup)} for the group`}
          </span>
        </div>
      </div>

      <div className="card-tags">
        {place.tags.map((tag) => (
          <span key={tag} className="tag">
            {tag}
          </span>
        ))}
      </div>

      <div className="card-actions">
        <button className="btn btn-quiet btn-sm" type="button" onClick={() => onOpenMap(item)}>
          View map
        </button>
        <a
          className="btn btn-outline btn-sm"
          href={mapsDirectionsUrl(origin, place.lat, place.lng)}
          target="_blank"
          rel="noreferrer"
        >
          Directions
        </a>
        <a
          className="btn btn-outline btn-sm"
          href={mapsPlaceUrl(place.lat, place.lng, place.name)}
          target="_blank"
          rel="noreferrer"
        >
          Google Maps
        </a>
      </div>
    </article>
  );
}

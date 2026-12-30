import { useEffect } from "react";
import { formatDistance, formatRupees, mapsDirectionsUrl, mapsEmbedUrl, mapsPlaceUrl } from "../lib/hunt";
import type { Coords, ScoredPlace } from "../types";

interface MapSheetProps {
  item: ScoredPlace;
  origin: Coords;
  onClose: () => void;
}

export function MapSheet({ item, origin, onClose }: MapSheetProps) {
  const { place } = item;
  const estimated = Boolean(place.estimated);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onClick={onClose} role="presentation">
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={`${place.name} on the map`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-head">
          <div>
            <p className="sheet-eyebrow">
              {place.area ? `${place.area} · ` : ""}
              {formatDistance(item.distanceKm)} away
            </p>
            <h2>{place.name}</h2>
            <p className="sheet-sub">{place.signature}</p>
          </div>
          <button className="sheet-close" type="button" onClick={onClose} aria-label="Close map">
            ✕
          </button>
        </div>

        <div className="sheet-map">
          <iframe
            title={`Map of ${place.name}`}
            src={mapsEmbedUrl(place.lat, place.lng)}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
          />
        </div>

        <div className="sheet-facts">
          <div className="fact">
            <span className="fact-label">Each</span>
            <span className="fact-value">
              {place.pricePerPerson === 0
                ? "Free"
                : `${estimated ? "~" : ""}${formatRupees(place.pricePerPerson)}`}
            </span>
          </div>
          <div className="fact">
            <span className="fact-label">Group total</span>
            <span className="fact-value">
              {estimated ? "~" : ""}
              {formatRupees(item.totalForGroup)}
            </span>
          </div>
          <div className="fact">
            <span className="fact-label">{estimated ? "Source" : "Rating"}</span>
            <span className="fact-value">
              {estimated ? "OpenStreetMap" : `★ ${place.rating.toFixed(1)}`}
            </span>
          </div>
          <div className="fact">
            <span className="fact-label">{estimated ? "Hours" : "Open till"}</span>
            <span className="fact-value">{place.openTill}</span>
          </div>
        </div>

        <div className="sheet-actions">
          <a
            className="btn btn-accent"
            href={mapsDirectionsUrl(origin, place.lat, place.lng)}
            target="_blank"
            rel="noreferrer"
          >
            Get directions
          </a>
          <a
            className="btn btn-outline"
            href={mapsPlaceUrl(place.lat, place.lng, place.name)}
            target="_blank"
            rel="noreferrer"
          >
            Open in Google Maps
          </a>
        </div>
      </div>
    </div>
  );
}

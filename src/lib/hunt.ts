import { PLACES } from "../data/places";
import { mlFit } from "./ml";
import type {
  CategoryChoice,
  CategoryId,
  DietChoice,
  HuntFilters,
  LatLng,
  Place,
  ScoredPlace,
  SortId,
} from "../types";

const EARTH_RADIUS_KM = 6371;

export function haversineKm(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const CATEGORY_LABELS: Record<CategoryChoice, string> = {
  all: "Anything fun",
  cafe: "Café",
  bar: "Bar / pub",
  restaurant: "Restaurant",
  biriyani: "Biriyani / Mandhi",
  activity: "Activity",
  streetfood: "Street food",
  dessert: "Ice cream & dessert",
};

export const DIET_LABELS: Record<DietChoice, string> = {
  any: "No filter",
  veg: "Pure veg",
  nonveg: "Non-veg",
};

/**
 * The least a person can realistically spend at each kind of place. A group
 * budget below these numbers is not a real meal or visit, so those places are
 * never offered as matches.
 */
export const MIN_SPEND_PER_HEAD: Record<CategoryId, number> = {
  cafe: 200,
  restaurant: 280,
  biriyani: 250,
  bar: 700,
  streetfood: 100,
  activity: 250,
  dessert: 150,
};

export interface HuntResult {
  matches: ScoredPlace[];
  /** Closest places in budget+category but slightly outside the radius. */
  justOutside: ScoredPlace[];
  cheapest: number | null;
  /** Cheapest realistic per-person spend among places in range and on diet. */
  cheapestPerHead: number | null;
  averageDistance: number;
  searched: number;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Feature vector handed to the ensemble. Kept in this order for every model:
 * budget fit, distance fit, per-head headroom, category fit, diet fit,
 * quality and data richness.
 */
function featuresFor(
  place: Place,
  context: {
    distanceKm: number;
    totalForGroup: number;
    perHeadBudget: number;
    filters: HuntFilters;
  },
): number[] {
  const { filters } = context;
  const budgetFit = clamp01(1 - context.totalForGroup / Math.max(filters.budget, 1));
  const distanceFit = clamp01(1 - context.distanceKm / Math.max(filters.radiusKm, 1));
  const headroom = clamp01(1 - place.pricePerPerson / Math.max(context.perHeadBudget, 1));
  const categoryFit =
    filters.category === "all" ? 0.85 : place.category === filters.category ? 1 : 0.1;
  const dietFit =
    filters.diet === "any"
      ? 1
      : place.diet === "both"
        ? 0.75
        : place.diet === filters.diet
          ? 1
          : 0.05;
  const quality = clamp01((place.rating - 3.5) / 1.5);
  const richness = clamp01(place.tags.length / 5);
  return [budgetFit, distanceFit, headroom, categoryFit, dietFit, quality, richness];
}

export function dietFits(diet: DietChoice, placeDiet: string): boolean {
  return diet === "any" ? true : placeDiet === diet || placeDiet === "both";
}

export function categoryFits(category: CategoryChoice, placeCategory: string): boolean {
  return category === "all" || placeCategory === category;
}

export function runHunt(
  filters: HuntFilters,
  origin: LatLng,
  sort: SortId = "vibe",
  places: Place[] = PLACES,
): HuntResult {
  const perHeadBudget = filters.budget / Math.max(1, filters.people);

  const scored: ScoredPlace[] = places.map((place) => {
    const distanceKm = haversineKm(origin, place);
    const totalForGroup = place.pricePerPerson * Math.max(1, filters.people);
    const fit = mlFit(
      featuresFor(place, { distanceKm, totalForGroup, perHeadBudget, filters }),
    );
    return {
      place,
      distanceKm,
      totalForGroup,
      score: fit.score,
      fit: { forest: fit.forest, tree: fit.tree, regression: fit.regression },
    };
  });

  const within = scored.filter(
    (item) =>
      item.distanceKm <= filters.radiusKm &&
      item.totalForGroup <= filters.budget &&
      dietFits(filters.diet, item.place.diet) &&
      categoryFits(filters.category, item.place.category),
  );

  const sorted = [...within].sort((a, b) => {
    switch (sort) {
      case "near":
        return a.distanceKm - b.distanceKm;
      case "cheap":
        return a.totalForGroup - b.totalForGroup;
      case "rating":
        return b.place.rating - a.place.rating;
      default:
        return b.score - a.score;
    }
  });

  const reachable = scored.filter(
    (item) =>
      item.distanceKm <= filters.radiusKm &&
      dietFits(filters.diet, item.place.diet) &&
      categoryFits(filters.category, item.place.category),
  );

  // Helpful nudges: in budget but a little too far, or in range but slightly over.
  const outside = scored
    .filter(
      (item) =>
        !within.includes(item) &&
        dietFits(filters.diet, item.place.diet) &&
        categoryFits(filters.category, item.place.category) &&
        item.distanceKm <= filters.radiusKm * 1.6 &&
        item.totalForGroup <= filters.budget * 1.15,
    )
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  return {
    matches: sorted,
    justOutside: outside,
    cheapest: sorted.length ? Math.min(...sorted.map((m) => m.totalForGroup)) : null,
    cheapestPerHead: reachable.length
      ? Math.min(...reachable.map((item) => item.place.pricePerPerson))
      : null,
    averageDistance: sorted.length
      ? sorted.reduce((sum, m) => sum + m.distanceKm, 0) / sorted.length
      : 0,
    searched: places.length,
  };
}

export function formatRupees(value: number): string {
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

export function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

export function mapsPlaceUrl(lat: number, lng: number, name: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${name} ${lat},${lng}`,
  )}`;
}

export function mapsDirectionsUrl(origin: LatLng, lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${lat},${lng}&travelmode=driving`;
}

export function mapsEmbedUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat},${lng}&z=16&output=embed`;
}

export function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

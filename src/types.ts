export type CategoryId = "cafe" | "bar" | "restaurant" | "biriyani" | "activity" | "streetfood" | "dessert";
export type CategoryChoice = CategoryId | "all";
export type DietId = "veg" | "nonveg" | "both";
export type DietChoice = "any" | "veg" | "nonveg";
export type SortId = "vibe" | "near" | "cheap" | "rating";

export interface Place {
  id: string;
  name: string;
  area: string;
  category: CategoryId;
  diet: DietId;
  /** Typical spend per person in rupees. 0 means free to enter. */
  pricePerPerson: number;
  rating: number;
  lat: number;
  lng: number;
  emoji: string;
  signature: string;
  tags: string[];
  openTill: string;
  /** Where the record came from: our curated list or live OpenStreetMap data. */
  source?: "curated" | "osm";
  /** True when the price (and quality signal) is inferred, not listed by the venue. */
  estimated?: boolean;
}

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Coords extends LatLng {
  label: string;
  isDemo: boolean;
}

export interface HuntFilters {
  /** Total budget for the whole group, in rupees. */
  budget: number;
  people: number;
  category: CategoryChoice;
  diet: DietChoice;
  radiusKm: number;
}

export interface ModelReadout {
  forest: number;
  tree: number;
  regression: number;
}

export interface ScoredPlace {
  place: Place;
  distanceKm: number;
  score: number;
  totalForGroup: number;
  /** Per-model fit probabilities from the ensemble, for transparency. */
  fit?: ModelReadout;
}

export interface HuntRecord {
  id: string;
  createdAt: number;
  filters: HuntFilters;
  locationLabel: string;
  resultCount: number;
  topPlace: string | null;
}

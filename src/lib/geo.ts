import { LOCATION_ANCHORS } from "../data/places";
import type { Coords } from "../types";

/**
 * Free-text location lookup: exact local anchors first, then OpenStreetMap's
 * Nominatim geocoder (no API key, CORS-enabled). Results are cached locally so
 * repeat searches don't hammer the public service.
 */

const NOMINATIM = "https://nominatim.openstreetmap.org";
const CACHE_KEY = "bitscout-geocode-v1";
const CACHE_TTL = 1000 * 60 * 60 * 24 * 14;
const CACHE_LIMIT = 80;
const MIN_INTERVAL = 1100; // Nominatim asks for at most one request per second.

interface NominatimAddress {
  suburb?: string;
  neighbourhood?: string;
  quarter?: string;
  village?: string;
  town?: string;
  city_district?: string;
  city?: string;
  municipality?: string;
  state_district?: string;
  state?: string;
  country?: string;
}

interface NominatimHit {
  display_name?: string;
  name?: string;
  lat?: string;
  lon?: string;
  address?: NominatimAddress;
}

interface CacheEntry {
  at: number;
  coords: Coords;
}

export type GeocodeOutcome =
  | { status: "ok"; coords: Coords }
  | { status: "none" }
  | { status: "offline" };

/** Chennai-style administrative labels read "Zone 13 Adyar" or "Ward 70"; show the area, never the ward number. */
function cleanZone(value: string): string {
  return value.replace(/^(zone|ward)\s*(no\.?\s*)?\d+\s*/i, "").trim();
}

let lastCall = 0;

async function throttle(): Promise<void> {
  const wait = MIN_INTERVAL - (Date.now() - lastCall);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastCall = Date.now();
}

function readCache(): Record<string, CacheEntry> {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CacheEntry>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeCache(key: string, coords: Coords): void {
  try {
    const all = readCache();
    all[key] = { at: Date.now(), coords };
    const fresh = Object.entries(all)
      .filter(([, entry]) => Date.now() - entry.at < CACHE_TTL)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, CACHE_LIMIT);
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(fresh)));
  } catch {
    /* storage can be unavailable in private modes */
  }
}

function localMatch(query: string): Coords | null {
  const text = query.toLowerCase().trim();
  if (!text) return null;

  const exact = LOCATION_ANCHORS.find((anchor) => anchor.label.toLowerCase() === text);
  // Prefix matches help half-typed anchors; anything more specific (an address
  // that merely contains a city name) goes to the geocoder instead.
  const partial =
    exact ?? LOCATION_ANCHORS.find((anchor) => anchor.label.toLowerCase().startsWith(text));

  if (!partial) return null;
  return { lat: partial.lat, lng: partial.lng, label: partial.label, isDemo: false };
}

function labelFrom(hit: NominatimHit, fallback: string): string {
  const address = hit.address ?? {};
  const primary = cleanZone(
    hit.name ??
      address.neighbourhood ??
      address.suburb ??
      address.quarter ??
      address.village ??
      address.town ??
      address.city_district ??
      address.city ??
      "",
  );

  const parts = (hit.display_name ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map(cleanZone);

  const city =
    address.city ??
    address.municipality ??
    address.town ??
    address.state_district ??
    parts.find((part) => part && part !== primary) ??
    "";

  if (primary && city && primary.toLowerCase() !== city.toLowerCase()) return `${primary}, ${city}`;
  if (primary) return primary;
  if (city) return city;

  const first = parts[0];
  if (first) return first;
  return fallback;
}

export async function geocode(query: string): Promise<GeocodeOutcome> {
  const text = query.trim();
  if (!text) return { status: "none" };

  const local = localMatch(text);
  if (local) return { status: "ok", coords: local };

  const cacheKey = text.toLowerCase();
  const cached = readCache()[cacheKey];
  if (cached && Date.now() - cached.at < CACHE_TTL) {
    return { status: "ok", coords: cached.coords };
  }

  try {
    await throttle();
    const url = `${NOMINATIM}/search?format=jsonv2&limit=1&accept-language=en&q=${encodeURIComponent(
      text,
    )}`;
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) return { status: "offline" };

    const hits = (await response.json()) as NominatimHit[];
    const hit = Array.isArray(hits) ? hits[0] : undefined;
    if (!hit) return { status: "none" };

    const lat = Number(hit.lat);
    const lng = Number(hit.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { status: "none" };

    const coords: Coords = { lat, lng, label: labelFrom(hit, text), isDemo: false };
    writeCache(cacheKey, coords);
    return { status: "ok", coords };
  } catch {
    return { status: "offline" };
  }
}

/** Best-effort readable label for GPS coordinates; failures are silent. */
export async function reverseLabel(lat: number, lng: number): Promise<string | null> {
  try {
    await throttle();
    const url = `${NOMINATIM}/reverse?format=jsonv2&zoom=16&accept-language=en&lat=${lat.toFixed(
      5,
    )}&lon=${lng.toFixed(5)}`;
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) return null;
    const hit = (await response.json()) as NominatimHit;
    const label = labelFrom(hit, "");
    return label || null;
  } catch {
    return null;
  }
}

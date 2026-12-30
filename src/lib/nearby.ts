import { BENGALURU, PLACES } from "../data/places";
import { CATEGORY_LABELS, MIN_SPEND_PER_HEAD, haversineKm } from "./hunt";
import { readDietKeyword } from "./ml";
import type { CategoryChoice, CategoryId, Coords, DietId, HuntFilters, Place } from "../types";

/**
 * Live place discovery for any location, using OpenStreetMap through
 * Nominatim's bounded amenity search (no API key, CORS-enabled).
 *
 * Nominatim caps every search at 50 results, which used to leave whole
 * neighbourhoods out. Dense categories are therefore searched in four
 * quadrants around you, so each part of the radius gets its own results.
 *
 * Nominatim has no menu prices, so per-person spend and the quality signal are
 * estimated deterministically from the venue type and its OSM tags. Around
 * Bengaluru our curated list is merged in because it carries real prices.
 */

const NOMINATIM = "https://nominatim.openstreetmap.org";
const NOMINATIM_PAUSE = 1050;
const NOMINATIM_LIMIT = 50;
const NOMINATIM_TIMEOUT_MS = 12000;
const OVERPASS = "https://overpass-api.de/api/interpreter";
const OVERPASS_MIRROR = "https://overpass.kumi.systems/api/interpreter";
const OVERPASS_TIMEOUT_MS = 25000;
const OVERPASS_LIMIT = 1500;

export interface NearbyResult {
  places: Place[];
  live: boolean;
  note: string | null;
}

interface RawPlace {
  id: string;
  name: string;
  lat: number;
  lng: number;
  tags: Record<string, string>;
  /** Set when a focused search (Biriyani / Mandhi) found the place. */
  forceCategory?: CategoryId;
}

interface OverpassElement {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
}

interface NominatimHit {
  osm_type?: string;
  osm_id?: number;
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  category?: string;
  type?: string;
  address?: Record<string, string>;
  extratags?: Record<string, string>;
}

interface SearchBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const EMOJI: Record<CategoryId, string> = {
  cafe: "☕",
  bar: "🍻",
  restaurant: "🍽️",
  biriyani: "🍛",
  activity: "🎯",
  streetfood: "🍢",
  dessert: "🍨",
};

const BASE_PRICE: Record<CategoryId, [number, number]> = {
  cafe: [260, 560],
  restaurant: [360, 980],
  biriyani: [240, 480],
  bar: [900, 1900],
  streetfood: [120, 320],
  activity: [300, 780],
  dessert: [180, 420],
};

const GAMING = /gaming|esports|e-sports|board game|arcade|game zone|playstation|xbox|vr cafe/i;
const ACTIVITY_NAME =
  /gaming|esports|e-sports|board game|game zone|playstation|xbox|\bvr\b|virtual reality|bowling|turf|cricket|snooker|billiard|trampoline|go.?kart|laser tag|amusement|play ?zone|arcade/i;
const LEISURE_ACTIVITY = new Set([
  "amusement_arcade",
  "bowling_alley",
  "escape_game",
  "sports_centre",
  "trampoline_park",
  "water_park",
]);
const DESSERT_NAME =
  /ice ?cream|gelato|sundae|dessert|creamery|frozen yogurt|froyo|gelateria|sweet shop|mithai/i;
const VEG_PATTERN = /vegetarian|vegan|pure veg|jain/i;
const NONVEG_PATTERN =
  /non[-_ ]?veg|chicken|mutton|kebab|biryani|biriyani|briyani|mandhi|mandi|buhari|kushka|seafood|fish|bbq|steak|meat|burger/i;
const BIRIYANI_PATTERN = /bir[yi]*ani|briyani|buhari|kushka|mandhi|mandi(?!r)/i;
const EXPLICIT_VEG_MARKER =
  /\bveg\b|vegetarian|vegan|pure\s*veg|jain|shakahari|satvik|sattvic|no\s+onion\s+no\s+garlic/i;
const MEAT_PATTERN =
  /chicken|mutton|lamb|beef|pork|fish|prawn|seafood|crab|squid|kebab|kabab|shawarma|steak|meat|egg|grill|bbq|tandoori|bacon|ham|sausage/i;

let lastNominatim = 0;
const nearbyCache = new Map<string, NearbyResult>();

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hash01(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 10000) / 10000;
}

function humanize(value: string): string {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .replace(/^(the|a|an)/, "");
}

/**
 * Municipal labels read "Zone 13 Adyar" or "Ward 136". They name a zone or a
 * ward number, not the venue's area, so they are never shown as the area.
 */
const ADMIN_LABEL = /\b(zone|ward)\b/i;

function cleanLocality(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/^[\s,·-]+|[\s,·-]+$/g, "")
    .trim();
}

function categoryOf(tags: Record<string, string>, name: string): CategoryId {
  const amenity = tags.amenity ?? "";
  const leisure = tags.leisure ?? "";
  const shop = tags.shop ?? "";

  if (
    ACTIVITY_NAME.test(name) ||
    LEISURE_ACTIVITY.has(leisure) ||
    amenity === "internet_cafe" ||
    amenity === "nightclub" ||
    shop === "video_games"
  ) {
    return "activity";
  }
  if (DESSERT_NAME.test(name)) return "dessert";
  if (amenity === "ice_cream" || shop === "ice_cream" || shop === "dessert") return "dessert";
  if (shop === "confectionery" || shop === "pastry" || shop === "frozen_yogurt") return "dessert";
  if (amenity === "bar" || amenity === "pub" || amenity === "biergarten") return "bar";
  if (BIRIYANI_PATTERN.test(name) || BIRIYANI_PATTERN.test(tags.cuisine ?? "")) return "biriyani";
  if (amenity === "fast_food" || amenity === "food_court") return "streetfood";
  if (amenity === "cafe") return "cafe";
  if (shop === "coffee" || shop === "bakery") return "cafe";
  if (amenity === "restaurant") return "restaurant";
  if (/chai|tea|coffee|bakery|cake/i.test(name)) return "cafe";
  return "restaurant";
}

function dietOf(tags: Record<string, string>, name: string): DietId {
  const haystack = `${tags.cuisine ?? ""} ${tags.description ?? ""} ${name}`;
  const declaredVeg =
    tags["diet:vegan"] === "yes" || tags["diet:vegetarian"] === "yes";
  const declaredNonVeg = tags["diet:non-vegetarian"] === "yes";

  const hasNonVegMarker = declaredNonVeg || /non[\s_-]?veg/i.test(haystack);
  const nonVegText = haystack.replace(/non[\s_-]?veg/gi, " ");
  const hasVegMarker = declaredVeg || EXPLICIT_VEG_MARKER.test(nonVegText);
  if (hasNonVegMarker && hasVegMarker) return "both";
  if (hasNonVegMarker) return "nonveg";
  if (hasVegMarker) return MEAT_PATTERN.test(nonVegText) ? "both" : "veg";

  // Learned keyword model: catches veg/non-veg names that use words the plain
  // patterns above do not list, such as "Udupi", "Bhavan", "Mandhi" or
  // "Alfaham".
  const learned = readDietKeyword(haystack);
  if (learned.diet !== "unknown") return learned.diet;

  const veg = VEG_PATTERN.test(haystack);
  const nonVeg = NONVEG_PATTERN.test(haystack);
  if (veg && !nonVeg) return "veg";
  if (nonVeg && !veg) return "nonveg";
  return "both";
}

function priceFor(raw: RawPlace, category: CategoryId): number {
  const [low, high] = BASE_PRICE[category];
  const cuisine = raw.tags.cuisine ?? "";
  let scale = 1;
  if (/fine[_ ]dining|seafood/i.test(cuisine)) scale = 1.45;
  if (/fast[_ ]food|pizza|burger/i.test(cuisine)) scale = 0.82;
  const spread = low + (high - low) * hash01(raw.id);
  // Never estimate below what a real visit costs for that kind of place.
  return Math.max(
    MIN_SPEND_PER_HEAD[category],
    Math.round((spread * scale) / 50) * 50,
  );
}

function qualityFor(raw: RawPlace): number {
  const signals = [
    raw.tags.website ?? raw.tags["contact:website"],
    raw.tags.phone ?? raw.tags["contact:phone"],
    raw.tags.opening_hours,
    raw.tags.wikidata ?? raw.tags.wikipedia,
    raw.tags.cuisine,
  ].filter(Boolean).length;
  const value = 3.85 + signals * 0.11 + hash01(`${raw.id}-quality`) * 0.32;
  return Math.round(Math.min(4.8, value) * 10) / 10;
}

/**
 * The venue's own locality from its address tags. Municipal zone and ward
 * labels are skipped, because "Zone 10 Kodambakkam" says nothing about where
 * the venue really is. When OSM has no locality, the street is shown as the
 * exact location; when that is missing too, the area stays empty.
 * We never fall back to the label of the place you searched from.
 */
function areaOf(tags: Record<string, string>): string {
  const candidates = [
    tags["addr:neighbourhood"],
    tags["addr:quarter"],
    tags["addr:suburb"],
    tags["addr:village"],
    tags["addr:town"],
    tags["addr:city_district"],
    tags["addr:street"],
    tags["addr:road"],
    tags["addr:city"],
  ];
  for (const candidate of candidates) {
    const raw = (candidate ?? "").trim();
    if (!raw || ADMIN_LABEL.test(raw) || /^\d+$/.test(raw)) continue;
    const value = cleanLocality(raw);
    if (value) return value.slice(0, 40);
  }
  return "";
}

function toPlace(raw: RawPlace): Place {
  const category = raw.forceCategory ?? categoryOf(raw.tags, raw.name);

  const cuisines = (raw.tags.cuisine ?? "")
    .split(";")
    .map((value) => humanize(value))
    .filter(Boolean)
    .slice(0, 2);

  const labels: string[] = [];
  if (GAMING.test(raw.name)) labels.push("Gaming");
  if (raw.tags.outdoor_seating === "yes") labels.push("Outdoor seats");
  if (raw.tags.takeaway === "yes") labels.push("Takeaway");
  if (raw.tags["diet:vegan"] === "yes") labels.push("Vegan");
  if (category === "dessert") labels.push("Dessert");
  if (cuisines.length === 0 && !labels.length) labels.push(CATEGORY_LABELS[category]);

  const hours = raw.tags.opening_hours
    ? raw.tags.opening_hours.replace(/;/g, " · ").slice(0, 26)
    : "Hours on Maps";

  return {
    id: raw.id,
    name: raw.name.slice(0, 64),
    area: areaOf(raw.tags),
    category,
    diet: dietOf(raw.tags, raw.name),
    pricePerPerson: priceFor(raw, category),
    rating: qualityFor(raw),
    lat: raw.lat,
    lng: raw.lng,
    emoji: EMOJI[category],
    signature: cuisines.length
      ? cuisines.join(" · ")
      : `${CATEGORY_LABELS[category]} mapped by OpenStreetMap`,
    tags: labels.slice(0, 3),
    openTill: hours,
    source: "osm",
    estimated: true,
  };
}

/* --------------------------------- sourcing -------------------------------- */

function boxFor(origin: Coords, radiusKm: number): SearchBox {
  const latDelta = radiusKm / 111.32;
  const lngDelta = radiusKm / (111.32 * Math.max(0.2, Math.cos((origin.lat * Math.PI) / 180)));
  return {
    left: origin.lng - lngDelta,
    right: origin.lng + lngDelta,
    top: origin.lat + latDelta,
    bottom: origin.lat - latDelta,
  };
}

function viewbox(box: SearchBox): string {
  return [box.left, box.top, box.right, box.bottom].map((value) => value.toFixed(5)).join(",");
}

/** Four boxes covering the same square, so each 50-result cap is spent locally. */
function quadrants(origin: Coords, radiusKm: number): SearchBox[] {
  const whole = boxFor(origin, radiusKm);
  return [
    { left: whole.left, right: origin.lng, top: whole.top, bottom: origin.lat },
    { left: origin.lng, right: whole.right, top: whole.top, bottom: origin.lat },
    { left: whole.left, right: origin.lng, top: origin.lat, bottom: whole.bottom },
    { left: origin.lng, right: whole.right, top: origin.lat, bottom: whole.bottom },
  ];
}

async function nominatimSearch(params: Record<string, string>): Promise<NominatimHit[]> {
  const wait = NOMINATIM_PAUSE - (Date.now() - lastNominatim);
  if (wait > 0) await pause(wait);
  lastNominatim = Date.now();

  const search = new URLSearchParams({
    format: "jsonv2",
    limit: String(NOMINATIM_LIMIT),
    extratags: "1",
    addressdetails: "1",
    "accept-language": "en",
    ...params,
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NOMINATIM_TIMEOUT_MS);
  try {
    const response = await fetch(`${NOMINATIM}/search?${search.toString()}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`nominatim ${response.status}`);
    const hits = (await response.json()) as NominatimHit[];
    return Array.isArray(hits) ? hits : [];
  } finally {
    clearTimeout(timer);
  }
}

interface PlannedSearch {
  amenity?: string;
  q?: string;
  box: SearchBox;
}

/**
 * Which searches to run for a category. Restaurant and café are dense enough to
 * hit the 50-result cap, so they are swept quadrant by quadrant; everything
 * else fits in one bounded search for the whole radius.
 */
function searchPlan(filters: HuntFilters, origin: Coords): PlannedSearch[] {
  const whole = boxFor(origin, filters.radiusKm);
  const spread = quadrants(origin, filters.radiusKm);
  const plan: PlannedSearch[] = [];
  const add = (amenity: string, boxes: SearchBox[]) =>
    boxes.forEach((box) => plan.push({ amenity, box }));

  switch (filters.category) {
    case "restaurant":
      add("restaurant", filters.radiusKm >= 2 ? spread : [whole]);
      break;
    case "cafe":
      add("cafe", filters.radiusKm >= 2 ? spread : [whole]);
      break;
    case "biriyani":
      for (const keyword of ["biriyani", "biryani", "briyani", "mandhi", "mandi biriyani"]) {
        plan.push({ q: keyword, box: whole });
      }
      break;
    case "bar":
      add("bar", [whole]);
      add("pub", [whole]);
      break;
    case "streetfood":
      add("fast_food", [whole]);
      add("food_court", [whole]);
      break;
    case "dessert":
      add("ice_cream", [whole]);
      plan.push({ q: "ice cream", box: whole });
      plan.push({ q: "dessert", box: whole });
      break;
    case "activity":
      add("internet_cafe", [whole]);
      plan.push({ q: "gaming cafe", box: whole });
      plan.push({ q: "bowling", box: whole });
      break;
    default:
      add("restaurant", filters.radiusKm >= 2 ? spread : [whole]);
      add("cafe", [whole]);
      add("bar", [whole]);
      add("fast_food", [whole]);
      add("ice_cream", [whole]);
      break;
  }

  return plan;
}

const NOT_FOOD_NAME =
  /institute|college|university|academy|school|vidya|mandir|temple|mosque|church|hospital|\bstreet\b|\broad\b/i;

function keywordOk(
  keyword: CategoryChoice | null,
  name: string,
  tags: Record<string, string>,
): boolean {
  // Keyword searches can match a college, a shop named "Arcade" or a gaming
  // institute, so only keep real hangout activities there.
  if (keyword === "activity") {
    if (/institute|college|university|academy|school|animation/i.test(name)) return false;
    return ACTIVITY_NAME.test(name) || LEISURE_ACTIVITY.has(tags.leisure ?? "");
  }
  // Biriyani keyword searches can match unrelated names, so keep only places
  // whose name or cuisine points to biriyani or mandhi.
  if (keyword === "biriyani") {
    if (NOT_FOOD_NAME.test(name)) return false;
    const haystack = `${name} ${tags.cuisine ?? ""}`;
    if (BIRIYANI_PATTERN.test(haystack)) return true;
    if (/hyderabad/i.test(haystack)) return Boolean(tags.amenity || tags.shop || tags.cuisine);
    return false;
  }
  return true;
}

function buildRaw(
  id: string,
  name: string,
  lat: number,
  lng: number,
  tags: Record<string, string>,
  keyword: CategoryChoice | null,
): RawPlace | null {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length < 2) return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (/^(restaurant|cafe|hotel|shop|building|food|bar)$/i.test(trimmed)) return null;
  if (/^(ward|zone)\b/i.test(trimmed)) return null;
  if (!keywordOk(keyword, trimmed, tags)) return null;
  return {
    id,
    name: trimmed,
    lat,
    lng,
    tags,
    forceCategory: keyword === "biriyani" ? "biriyani" : undefined,
  };
}

/**
 * One Overpass query returns every mapped place of the needed kind in the
 * whole radius, with no 50-result cap. Dense areas get far more venues than
 * the paged Nominatim search can give.
 */
function overpassQuery(filters: HuntFilters, origin: Coords): string {
  const radius = Math.max(500, Math.round(filters.radiusKm * 1000));
  const at = `(around:${radius},${origin.lat.toFixed(5)},${origin.lng.toFixed(5)})`;
  const parts: string[] = [];
  const add = (part: string) => parts.push(part);

  switch (filters.category) {
    case "restaurant":
      add(`nwr["amenity"="restaurant"]${at}`);
      break;
    case "cafe":
      add(`nwr["amenity"="cafe"]${at}`);
      add(`nwr["shop"~"^(coffee|bakery|tea)$"]${at}`);
      break;
    case "biriyani":
      add(
        `nwr["name"~"biryani|biriyani|briyani|buhari|kushka|mandhi|mandi\\b|hyderabadi|dum biryani|dindigul|thalappakatti",i]${at}`,
      );
      add(
        `nwr["cuisine"~"biryani|biriyani|briyani|mandhi|mandi|buhari|kushka|hyderabad",i]${at}`,
      );
      break;
    case "bar":
      add(`nwr["amenity"~"^(bar|pub|biergarten|nightclub)$"]${at}`);
      break;
    case "streetfood":
      add(`nwr["amenity"~"^(fast_food|food_court)$"]${at}`);
      break;
    case "dessert":
      add(`nwr["amenity"="ice_cream"]${at}`);
      add(`nwr["shop"~"^(ice_cream|confectionery|pastry|frozen_yogurt|dessert)$"]${at}`);
      add(
        `nwr["amenity"~"^(restaurant|fast_food|cafe)$"]["name"~"ice ?cream|gelato|dessert|sundae|creamery|froyo|mithai|sweet",i]${at}`,
      );
      break;
    case "activity":
      add(
        `nwr["leisure"~"^(amusement_arcade|bowling_alley|escape_game|trampoline_park|water_park)$"]${at}`,
      );
      add(`nwr["amenity"="internet_cafe"]${at}`);
      add(
        `nwr["leisure"="sports_centre"]["name"~"turf|cricket|football|badminton|snooker|billiard|bowling|arcade|gaming",i]${at}`,
      );
      add(
        `nwr["amenity"~"^(cafe|restaurant|fast_food)$"]["name"~"gaming|esports|e-sports|board game|game zone|playstation|xbox|vr cafe|arcade",i]${at}`,
      );
      break;
    default:
      add(
        `nwr["amenity"~"^(restaurant|cafe|bar|pub|fast_food|food_court|ice_cream|biergarten)$"]${at}`,
      );
      add(`nwr["shop"~"^(coffee|bakery|ice_cream|confectionery|pastry)$"]${at}`);
      break;
  }

  return `[out:json][timeout:20];\n(\n${parts.join(";\n")};\n);\nout center tags ${OVERPASS_LIMIT};`;
}

async function overpassFetch(query: string): Promise<OverpassElement[] | null> {
  for (const endpoint of [OVERPASS, OVERPASS_MIRROR]) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), OVERPASS_TIMEOUT_MS);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      if (!response.ok) continue;
      const payload = (await response.json()) as { elements?: OverpassElement[] };
      return Array.isArray(payload.elements) ? payload.elements : [];
    } catch {
      // Try the mirror next.
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

async function fetchOverpassRaw(
  filters: HuntFilters,
  origin: Coords,
): Promise<RawPlace[] | null> {
  const elements = await overpassFetch(overpassQuery(filters, origin));
  if (elements === null) return null;
  const keyword: CategoryChoice | null = filters.category === "all" ? null : filters.category;
  const raw: RawPlace[] = [];
  const seen = new Set<string>();

  for (const element of elements) {
    const tags: Record<string, string> = { ...(element.tags ?? {}) };
    if (tags.highway || tags.place || tags.boundary || tags.waterway || tags.railway) continue;
    const name = (tags.name ?? tags["name:en"] ?? "").trim();
    const lat = element.lat ?? element.center?.lat;
    const lng = element.lon ?? element.center?.lon;
    if (typeof lat !== "number" || typeof lng !== "number") continue;
    const key = `${element.type ?? "node"}/${element.id ?? nameKey(name)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = buildRaw(`osm-${key}`, name, lat, lng, tags, keyword);
    if (entry) raw.push(entry);
  }

  return raw;
}

async function fetchNominatimRaw(
  filters: HuntFilters,
  origin: Coords,
): Promise<RawPlace[] | null> {
  const boxes = searchPlan(filters, origin);
  const raw: RawPlace[] = [];
  const seen = new Set<string>();
  let attempts = 0;
  let failures = 0;

  const push = (hit: NominatimHit, keyword: CategoryChoice | null = null) => {
    const name = (hit.name ?? hit.display_name?.split(",")[0] ?? "").trim();
    const lat = Number(hit.lat);
    const lng = Number(hit.lon);
    if (!name || name.length < 2 || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    // Buildings, streets and other map furniture are not hangout spots.
    if (hit.category === "building" || hit.category === "highway" || hit.category === "place") {
      return;
    }

    const tags: Record<string, string> = { ...(hit.extratags ?? {}) };
    if (hit.category && hit.type) tags[hit.category] = hit.type;
    for (const field of [
      "neighbourhood",
      "quarter",
      "suburb",
      "city_district",
      "city",
      "town",
      "state",
    ] as const) {
      const value = hit.address?.[field];
      if (value && !tags[`addr:${field}`]) tags[`addr:${field}`] = value;
    }
    const road = hit.address?.road;
    if (road && !tags["addr:street"] && !tags["addr:road"]) tags["addr:street"] = road;

    const key = `${hit.osm_type ?? "n"}/${hit.osm_id ?? nameKey(name)}`;
    if (seen.has(key)) return;
    const entry = buildRaw(`osm-${key}`, name, lat, lng, tags, keyword);
    if (!entry) return;
    seen.add(key);
    raw.push(entry);
  };

  for (const step of boxes) {
    try {
      attempts += 1;
      const hits = await nominatimSearch(
        step.amenity
          ? { amenity: step.amenity, viewbox: viewbox(step.box), bounded: "1" }
          : { q: step.q ?? "", viewbox: viewbox(step.box), bounded: "1" },
      );
      hits.forEach((hit) => push(hit, step.q ? filters.category : null));
    } catch {
      failures += 1;
    }
  }

  if (attempts > 0 && failures === attempts) return null;
  return raw;
}

async function fetchNearbyRaw(
  filters: HuntFilters,
  origin: Coords,
): Promise<RawPlace[] | null> {
  // Both sources read OpenStreetMap, but each one misses different venues, so
  // run them together and merge. Duplicate names are removed later.
  const [overpass, nominatim] = await Promise.all([
    fetchOverpassRaw(filters, origin),
    fetchNominatimRaw(filters, origin),
  ]);
  if (overpass === null && nominatim === null) return null;
  return [...(overpass ?? []), ...(nominatim ?? [])];
}

/* ---------------------------------- public --------------------------------- */

export async function fetchNearbyPlaces(
  origin: Coords,
  filters: HuntFilters,
): Promise<NearbyResult> {
  const cacheKey = [
    origin.lat.toFixed(3),
    origin.lng.toFixed(3),
    filters.radiusKm,
    filters.category,
  ].join("|");
  const cached = nearbyCache.get(cacheKey);
  if (cached) return cached;

  const raw = await fetchNearbyRaw(filters, origin);
  const live = raw !== null;
  const places = new Map<string, Place>();
  const nearBengaluru = haversineKm(origin, BENGALURU) <= filters.radiusKm + 30;

  // Curated Bengaluru entries carry real menu prices, so prefer them.
  if (nearBengaluru) {
    for (const place of PLACES) {
      if (haversineKm(origin, place) <= filters.radiusKm * 1.3) {
        places.set(nameKey(place.name), { ...place, source: "curated" });
      }
    }
  }

  for (const entry of raw ?? []) {
    const key = nameKey(entry.name);
    if (!key || places.has(key)) continue;
    places.set(key, toPlace(entry));
  }

  const list = [...places.values()];
  const result: NearbyResult = live
    ? {
        places: list,
        live: true,
        note: list.length
          ? "Live names and locations from OpenStreetMap · prices are indicative for the venue type."
          : "No mapped places in this radius yet. Try a wider distance.",
      }
    : {
        places: list,
        live: false,
        note: list.length
          ? "Live map data is unreachable right now, so this is our curated Bengaluru list."
          : "We could not reach the live map service. Check your connection and try again.",
      };

  nearbyCache.set(cacheKey, result);
  return result;
}

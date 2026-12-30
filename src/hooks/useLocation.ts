import { useCallback, useState } from "react";
import { AREA_ANCHORS } from "../data/places";
import { geocode, reverseLabel } from "../lib/geo";
import type { Coords } from "../types";

/**
 * Location starts unset (a demo anchor) so nothing is claimed about the user
 * until they either type a place or tap "Use GPS".
 */
const FALLBACK = AREA_ANCHORS[0];

export type ResolveOutcome = { coords: Coords } | { error: string };

export function useLocation() {
  const [coords, setCoords] = useState<Coords>({
    lat: FALLBACK.lat,
    lng: FALLBACK.lng,
    label: "",
    isDemo: true,
  });
  const [locating, setLocating] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const detect = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setError("Your browser can't share location. Type a place instead.");
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        setCoords({
          lat: latitude,
          lng: longitude,
          label: "Your current location",
          isDemo: false,
        });
        setLocating(false);
        void reverseLabel(latitude, longitude).then((label) => {
          if (!label) return;
          setCoords((previous) =>
            Math.abs(previous.lat - latitude) < 1e-6 && Math.abs(previous.lng - longitude) < 1e-6
              ? { ...previous, label }
              : previous,
          );
        });
      },
      (err) => {
        setLocating(false);
        setError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. Type a place instead."
            : "Couldn't get your location. Type a place instead.",
        );
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  }, []);

  /** Turns typed text into coordinates anywhere in the world, or an error. */
  const applyText = useCallback(async (text: string): Promise<ResolveOutcome> => {
    const query = text.trim();
    if (!query) return { error: "Type a city, area or landmark." };

    setResolving(true);
    const outcome = await geocode(query);
    setResolving(false);

    if (outcome.status === "ok") {
      setCoords(outcome.coords);
      setError(null);
      return { coords: outcome.coords };
    }

    return {
      error:
        outcome.status === "offline"
          ? "We couldn't reach the place search. Check your connection, or use GPS."
          : `We couldn't find “${query}”. Try a city, area or landmark, or use GPS.`,
    };
  }, []);

  return { coords, locating, resolving, error, detect, applyText };
}

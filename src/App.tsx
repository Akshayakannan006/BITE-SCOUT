import { useEffect, useMemo, useRef, useState } from "react";
import { AdminPanel } from "./components/AdminPanel";
import DotField from "./components/DotField";
import { Header } from "./components/Header";
import { HistoryPanel } from "./components/HistoryPanel";
import { HuntForm } from "./components/HuntForm";
import { IntroSplash } from "./components/IntroSplash";
import { MapSheet } from "./components/MapSheet";
import { ResultCard } from "./components/ResultCard";
import { useAuth } from "./hooks/useAuth";
import { useHuntHistory } from "./hooks/useHuntHistory";
import { useLocation } from "./hooks/useLocation";
import { useTheme } from "./hooks/useTheme";
import { CATEGORY_LABELS, DIET_LABELS, formatRupees, runHunt } from "./lib/hunt";
import { fetchNearbyPlaces } from "./lib/nearby";
import type { Coords, HuntFilters, HuntRecord, Place, ScoredPlace, SortId } from "./types";

const DEFAULT_FILTERS: HuntFilters = {
  budget: 2000,
  people: 4,
  category: "all",
  diet: "any",
  radiusKm: 5,
};

const SORTS: { id: SortId; label: string }[] = [
  { id: "vibe", label: "Best match" },
  { id: "near", label: "Closest" },
  { id: "cheap", label: "Cheapest" },
  { id: "rating", label: "Top rated" },
];

const INITIAL_CARDS = 12;

export default function App() {
  const { user, status, isAdmin, error: authError, signInWithGoogle, signOutUser, clearError } =
    useAuth();
  const { coords, locating, resolving, error: locationError, detect, applyText } = useLocation();
  const { theme, toggleTheme } = useTheme();
  const history = useHuntHistory(user?.uid ?? null);

  const [introDone, setIntroDone] = useState(false);
  const [view, setView] = useState<"home" | "history">("home");
  const [filters, setFilters] = useState<HuntFilters>(DEFAULT_FILTERS);
  const [applied, setApplied] = useState<HuntFilters>(DEFAULT_FILTERS);
  const [places, setPlaces] = useState<Place[]>([]);
  const [origin, setOrigin] = useState<Coords | null>(null);
  const [live, setLive] = useState(false);
  const [sourceNote, setSourceNote] = useState<string | null>(null);
  const [locationText, setLocationText] = useState("");
  const [locationHint, setLocationHint] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(INITIAL_CARDS);
  const [sort, setSort] = useState<SortId>("vibe");
  const [selected, setSelected] = useState<ScoredPlace | null>(null);
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const [pulseKey, setPulseKey] = useState(0);
  const resultsRef = useRef<HTMLDivElement>(null);

  const activeOrigin = origin ?? coords;
  const result = useMemo(
    () => runHunt(applied, activeOrigin, sort, places),
    [applied, activeOrigin, sort, places],
  );
  const perHead = Math.round(applied.budget / Math.max(1, applied.people));
  const dirty =
    filters.budget !== applied.budget ||
    filters.people !== applied.people ||
    filters.category !== applied.category ||
    filters.diet !== applied.diet ||
    filters.radiusKm !== applied.radiusKm;

  const notify = (message: string) => setToast({ id: Date.now(), message });

  useEffect(() => {
    if (view === "history") window.scrollTo({ top: 0, behavior: "smooth" });
  }, [view]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (authError) {
      notify(authError);
      clearError();
    }
  }, [authError, clearError]);

  async function search(next: HuntFilters, textOverride?: string) {
    if (searching) return;
    const typed = (textOverride ?? locationText).trim();
    setLocationHint(null);
    setSearchError(null);

    let resolvedOrigin = coords;
    if (typed) {
      const outcome = await applyText(typed);
      if ("error" in outcome) {
        setLocationHint(outcome.error);
        return;
      }
      resolvedOrigin = outcome.coords;
    } else if (coords.isDemo) {
      setLocationHint("Type a city, area or landmark, or tap Use GPS so we know where to look.");
      return;
    }

    setFilters(next);
    setApplied(next);
    setSearching(true);

    try {
      const nearby = await fetchNearbyPlaces(resolvedOrigin, next);
      const fresh = runHunt(next, resolvedOrigin, sort, nearby.places);

      setOrigin(resolvedOrigin);
      setPlaces(nearby.places);
      setLive(nearby.live);
      setSourceNote(nearby.note);
      setHasSearched(true);
      setVisibleCount(INITIAL_CARDS);
      setPulseKey((key) => key + 1);

      if (user) {
        await history.saveHunt(
          next,
          resolvedOrigin.label,
          fresh.matches.length,
          fresh.matches[0]?.place.name ?? null,
        );
        notify(
          fresh.matches.length
            ? `Saved ${fresh.matches.length} spot${fresh.matches.length === 1 ? "" : "s"} for ${formatRupees(next.budget)}.`
            : "Saved this hunt, we will keep it for next time.",
        );
      }
    } catch {
      setSearchError("Something went wrong while scouting. Please try again.");
    } finally {
      setSearching(false);
      window.setTimeout(
        () => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
        80,
      );
    }
  }

  function reuseHunt(record: HuntRecord) {
    setView("home");
    setLocationText(record.locationLabel);
    setSort("vibe");
    void search(record.filters, record.locationLabel);
    notify(`Loaded "${record.topPlace ?? "that hunt"}" plan.`);
  }

  const shown = result.matches.slice(0, visibleCount);
  const remaining = Math.max(0, result.matches.length - shown.length);
  const cheapestGroup = result.cheapestPerHead
    ? result.cheapestPerHead * Math.max(1, applied.people)
    : null;

  return (
    <div className="app">
      <div className="dot-layer" aria-hidden="true">
        <DotField
          dotRadius={1.35}
          dotSpacing={13}
          gradientFrom={theme === "dark" ? "#5c2134" : "#bb4368"}
          gradientTo={theme === "dark" ? "#241019" : "#a62a50"}
          cursorRadius={230}
          bulgeStrength={0.55}
          glowColor={theme === "dark" ? "#ffdfb9" : "#c25b7a"}
          glowRadius={150}
          glowIntensity={theme === "dark" ? 0.32 : 0.18}
          baseOpacity={theme === "light" ? 0.4 : 0.5}
          waveAmplitude={4}
          speed={0.6}
          interactive
          holdToZoom
          intro
        />
      </div>

      <div className="shell">
        <Header
          user={user}
          status={status}
          theme={theme}
          onToggleTheme={toggleTheme}
          onSignIn={() => void signInWithGoogle()}
          onSignOut={() => {
            setView("home");
            void signOutUser();
          }}
          onHistory={() => setView("history")}
          onHome={() => {
            setView("home");
            setIntroDone(false);
          }}
          savedCount={history.records.length}
        />

        {view === "history" ? (
          <HistoryPanel
            user={user}
            records={history.records}
            loading={history.loading}
            error={history.error}
            onSignIn={() => void signInWithGoogle()}
            onReuse={reuseHunt}
            onDelete={(id) => void history.removeHunt(id)}
            onBack={() => setView("home")}
          />
        ) : (
        <>
        <main className="intro">
          <h1>Find a hangout that fits.</h1>
          <p>
            Six quick answers and we will shortlist real places near you: budget, group size,
            food preference and distance included.
          </p>
        </main>

        <HuntForm
          filters={filters}
          locationText={locationText}
          locationHint={locationHint}
          locationError={locationError}
          coordsLabel={coords.isDemo ? "" : coords.label}
          locating={locating}
          resolving={resolving}
          submitting={searching}
          onChange={setFilters}
          onLocationChange={(text) => {
            setLocationText(text);
            setLocationHint(null);
          }}
          onUseGps={() => {
            setLocationText("");
            setLocationHint(null);
            detect();
          }}
          onSubmit={() => void search(filters)}
        />

        {searchError && <p className="form-error">{searchError}</p>}

        {searching && (
          <section className="scout">
            <div className="ld-radar" aria-hidden="true" />
            <div>
              <p className="eyebrow">Checking the map</p>
              <h2>Looking around {origin?.label || coords.label || "you"}…</h2>
              <p className="scout-note">
                Every place is checked for real group spend, distance from you, and the food you
                asked for before it reaches the list.
              </p>
            </div>
          </section>
        )}

        {hasSearched && (
          <>
            <section className="results" ref={resultsRef} key={`${pulseKey}-${sort}`}>
              <div className="results-head">
                <div>
                  <p className="eyebrow">{activeOrigin.label || "Around you"}</p>
                  <h2>
                    {result.matches.length > 0
                      ? `${result.matches.length} spot${result.matches.length === 1 ? "" : "s"} that fit`
                      : "Nothing fits yet"}
                  </h2>
                  <div className="meta-row">
                    <span>{applied.people} people</span>
                    <span>{formatRupees(applied.budget)} total</span>
                    <span>{formatRupees(perHead)} each</span>
                    <span>{CATEGORY_LABELS[applied.category]}</span>
                    <span>{DIET_LABELS[applied.diet]}</span>
                    <span>Within {applied.radiusKm} km</span>
                    <span>{result.searched} scanned</span>
                  </div>
                  {sourceNote && (
                    <p className="source-note">
                      <span className={`source-dot${live ? " source-dot-live" : ""}`} />
                      {sourceNote}
                    </p>
                  )}
                  <p className="source-note">
                    Distances are measured from {activeOrigin.label || "your location"}
                    {activeOrigin.isDemo ? "" : ""}.
                  </p>
                </div>
                {result.matches.length > 0 && (
                  <div className="sort-row" role="group" aria-label="Sort results">
                    {SORTS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        className={`tab ${sort === option.id ? "tab-on" : ""}`}
                        onClick={() => setSort(option.id)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {result.matches.length > 0 ? (
                <>
                  <div className="card-grid">
                    {shown.map((item, index) => (
                      <ResultCard
                        key={item.place.id}
                        item={item}
                        index={index}
                        origin={activeOrigin}
                        onOpenMap={setSelected}
                      />
                    ))}
                  </div>

                  {remaining > 0 && (
                    <div className="show-more">
                      <button
                        className="btn btn-outline"
                        type="button"
                        onClick={() => setVisibleCount((count) => count + 12)}
                      >
                        Show {Math.min(12, remaining)} more
                      </button>
                      <span>
                        {shown.length} of {result.matches.length} shown
                      </span>
                    </div>
                  )}

                  {!user && status === "signed-out" && (
                    <div className="save-banner">
                      <div>
                        <strong>Like this plan?</strong>
                        <p>Sign in with Google and it stays saved for next time.</p>
                      </div>
                      <button
                        className="btn btn-accent btn-sm"
                        type="button"
                        onClick={() => void signInWithGoogle()}
                      >
                        Sign in
                      </button>
                    </div>
                  )}

                  {result.justOutside.length > 0 && (
                    <div className="near-misses">
                      <h3>Almost fits. Worth a stretch?</h3>
                      <ul>
                        {result.justOutside.map((item) => (
                          <li key={item.place.id}>
                            <button
                              className="near-miss-btn"
                              type="button"
                              onClick={() => {
                                const next: HuntFilters = {
                                  ...applied,
                                  budget: Math.max(applied.budget + 300, item.totalForGroup),
                                  radiusKm: Math.max(applied.radiusKm, Math.ceil(item.distanceKm)),
                                };
                                void search(next);
                              }}
                            >
                              {item.place.name}
                              <small>
                                {item.place.estimated ? "~" : ""}
                                {formatRupees(item.totalForGroup)} · {item.distanceKm.toFixed(1)} km
                              </small>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              ) : (
                <div className="empty">
                  <h3>No spot passed every check</h3>
                  <p>
                    We checked {result.searched} mapped places around{" "}
                    {activeOrigin.label || "you"}. Nothing matched{" "}
                    {formatRupees(applied.budget)} for {applied.people} people within{" "}
                    {applied.radiusKm} km.
                  </p>
                  {cheapestGroup !== null && cheapestGroup > applied.budget && (
                    <p className="empty-tip">
                      Realistically, {applied.people} people need about{" "}
                      {formatRupees(cheapestGroup)} here, and the cheapest per person is{" "}
                      {formatRupees(result.cheapestPerHead ?? 0)}.
                    </p>
                  )}
                  <div className="empty-actions">
                    <button
                      className="btn btn-accent btn-sm"
                      type="button"
                      onClick={() =>
                        void search({
                          ...filters,
                          budget: Math.round(applied.budget * 1.5),
                          diet: "any",
                        })
                      }
                    >
                      Stretch the budget
                    </button>
                    <button
                      className="btn btn-outline btn-sm"
                      type="button"
                      onClick={() =>
                        void search({ ...filters, radiusKm: Math.min(10, applied.radiusKm + 2) })
                      }
                    >
                      Go a bit further
                    </button>
                  </div>
                </div>
              )}

              {dirty && (
                <p className="form-hint">
                  Your answers changed. Run “Scout places” again to refresh this list.
                </p>
              )}
            </section>

            {isAdmin && <AdminPanel />}
          </>
        )}
        </>
        )}

        <footer className="footer">
          <p>
            Names and locations come from OpenStreetMap; menu prices on live entries are estimates
            for the venue type. Check the menu on Google Maps before you commit.
          </p>
        </footer>
      </div>

      {selected && (
        <MapSheet item={selected} origin={activeOrigin} onClose={() => setSelected(null)} />
      )}

      {toast && (
        <div className="toast" role="status" key={toast.id}>
          {toast.message}
        </div>
      )}

      {!introDone && <IntroSplash theme={theme} onEnter={() => setIntroDone(true)} />}
    </div>
  );
}

import { useEffect, useState } from "react";
import { collectionGroup, getDocs, limit, query } from "firebase/firestore";
import { db } from "../firebase";
import { CATEGORY_LABELS, DIET_LABELS, formatRupees, timeAgo } from "../lib/hunt";
import type { HuntRecord } from "../types";

interface AdminHunt extends HuntRecord {
  ownerId: string;
}

/**
 * Read-only admin view. It only renders for a UID listed in the owner-managed
 * "admins" collection, and Firestore rules allow the query only for admins.
 */
export function AdminPanel() {
  const [hunts, setHunts] = useState<AdminHunt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getDocs(query(collectionGroup(db, "hunts"), limit(200)))
      .then((snapshot) => {
        if (!active) return;
        const rows = snapshot.docs.map((d) => ({
          id: d.id,
          ownerId: d.ref.parent.parent?.id ?? "",
          ...(d.data() as Omit<HuntRecord, "id">),
        }));
        rows.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
        setHunts(rows);
        setLoading(false);
      })
      .catch((err: { code?: string }) => {
        if (!active) return;
        setError(
          err.code === "permission-denied"
            ? "Admin rules are not active yet. Publish firestore.rules."
            : "Couldn't load hunts for the admin view.",
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="history admin-panel">
      <div className="history-head">
        <div>
          <p className="eyebrow">Admin</p>
          <h2>All saved hunts</h2>
        </div>
        {!loading && !error && <span className="history-count">{hunts.length} shown</span>}
      </div>

      {loading ? (
        <div className="history-skeleton">
          <span />
          <span />
        </div>
      ) : error ? (
        <p className="history-error">{error}</p>
      ) : hunts.length === 0 ? (
        <div className="history-empty">
          <p>No user has saved a hunt yet.</p>
        </div>
      ) : (
        <ul className="history-list">
          {hunts.map((hunt) => (
            <li key={`${hunt.ownerId}-${hunt.id}`} className="history-item">
              <div className="history-main">
                <strong>
                  {formatRupees(hunt.filters.budget)} · {hunt.filters.people} people ·{" "}
                  {CATEGORY_LABELS[hunt.filters.category] ?? hunt.filters.category}
                </strong>
                <span>
                  {hunt.filters.radiusKm} km · {DIET_LABELS[hunt.filters.diet]} ·{" "}
                  {hunt.locationLabel || "unknown area"} · user {hunt.ownerId.slice(0, 8)}
                </span>
                <em>
                  {hunt.resultCount} match{hunt.resultCount === 1 ? "" : "es"}
                  {hunt.topPlace ? ` · top pick ${hunt.topPlace}` : ""} ·{" "}
                  {timeAgo(hunt.createdAt)}
                </em>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

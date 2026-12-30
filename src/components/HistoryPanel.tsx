import { CATEGORY_LABELS, DIET_LABELS, formatRupees, timeAgo } from "../lib/hunt";
import type { HuntRecord } from "../types";
import type { User } from "firebase/auth";

interface HistoryPanelProps {
  user: User | null;
  records: HuntRecord[];
  loading: boolean;
  error: string | null;
  onSignIn: () => void;
  onReuse: (record: HuntRecord) => void;
  onDelete: (id: string) => void;
  onBack: () => void;
}

export function HistoryPanel({
  user,
  records,
  loading,
  error,
  onSignIn,
  onReuse,
  onDelete,
  onBack,
}: HistoryPanelProps) {
  return (
    <section className="history" aria-label="Search history">
      <div className="history-head">
        <div>
          <p className="eyebrow">Profile</p>
          <h2>Your search history</h2>
        </div>
        <div className="history-head-actions">
          {user && records.length > 0 && (
            <span className="history-count">{records.length} saved</span>
          )}
          <button className="btn btn-outline btn-sm" type="button" onClick={onBack}>
            ← Back
          </button>
        </div>
      </div>

      {!user ? (
        <div className="history-empty">
          <p>Sign in with Google and every hunt you run is saved here for next time.</p>
          <button className="btn btn-accent btn-sm" type="button" onClick={onSignIn}>
            Sign in
          </button>
        </div>
      ) : loading ? (
        <div className="history-skeleton">
          <span />
          <span />
        </div>
      ) : records.length === 0 ? (
        <div className="history-empty">
          <p>Nothing saved yet. Your next search lands here.</p>
        </div>
      ) : (
        <ul className="history-list">
          {records.map((record) => (
            <li key={record.id} className="history-item">
              <button className="history-main" type="button" onClick={() => onReuse(record)}>
                <strong>
                  {formatRupees(record.filters.budget)} · {record.filters.people} people ·{" "}
                  {CATEGORY_LABELS[record.filters.category] ?? record.filters.category}
                </strong>
                <span>
                  {record.filters.radiusKm} km · {DIET_LABELS[record.filters.diet]} ·{" "}
                  {record.locationLabel || "your area"}
                </span>
                <em>
                  {record.resultCount} match{record.resultCount === 1 ? "" : "es"}
                  {record.topPlace ? ` · top pick ${record.topPlace}` : ""} ·{" "}
                  {timeAgo(record.createdAt)}
                </em>
              </button>
              <div className="history-actions">
                <button
                  className="btn btn-outline btn-sm"
                  type="button"
                  onClick={() => onReuse(record)}
                >
                  Reuse
                </button>
                <button
                  className="icon-btn"
                  type="button"
                  onClick={() => onDelete(record.id)}
                  aria-label="Delete this saved hunt"
                  title="Delete"
                >
                  ✕
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {error && <p className="history-error">{error}</p>}
    </section>
  );
}

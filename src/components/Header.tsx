import { useEffect, useRef, useState } from "react";
import { BiteScoutLogo } from "./BiteScoutLogo";
import type { AuthStatus } from "../hooks/useAuth";
import type { Theme } from "../hooks/useTheme";
import type { User } from "firebase/auth";

interface HeaderProps {
  user: User | null;
  status: AuthStatus;
  theme: Theme;
  onToggleTheme: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onHistory: () => void;
  onHome: () => void;
  savedCount: number;
}

export function Header({
  user,
  status,
  theme,
  onToggleTheme,
  onSignIn,
  onSignOut,
  onHistory,
  onHome,
  savedCount,
}: HeaderProps) {
  const isDark = theme === "dark";
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!user) setMenuOpen(false);
  }, [user]);

  return (
    <header className="header">
      <button className="brand brand-btn" type="button" onClick={onHome} title="Back to intro">
        <BiteScoutLogo className="brand-logo" withRoute={false} />
        <span className="brand-copy">
          <span className="brand-title">BITESCOUT</span>
          <span className="brand-sub">Hangouts by budget, anywhere.</span>
        </span>
      </button>

      <nav className="nav" aria-label="Account and appearance">
        <button
          className="theme-btn"
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          title={isDark ? "Light mode" : "Dark mode"}
        >
          {isDark ? <SunIcon /> : <MoonIcon />}
        </button>

        {status === "loading" ? (
          <div className="auth-skeleton" aria-label="Checking sign-in" />
        ) : user ? (
          <div className="account" ref={menuRef}>
            <button
              className="account-trigger"
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={`Account menu for ${user.displayName ?? user.email ?? "user"}`}
              title={user.displayName ?? user.email ?? ""}
            >
              {user.photoURL ? (
                <img className="avatar" src={user.photoURL} alt="" referrerPolicy="no-referrer" />
              ) : (
                <div className="avatar avatar-fallback" aria-hidden="true">
                  {(user.displayName ?? user.email ?? "?").charAt(0).toUpperCase()}
                </div>
              )}
              <span className="account-name">
                {user.displayName?.split(" ")[0] ?? "Friend"}
              </span>
              <svg
                className="account-caret"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M6 9l6 6 6-6"
                />
              </svg>
            </button>

            {menuOpen && (
              <div className="account-menu" role="menu" aria-label="Profile options">
                <button
                  className="account-menu-item"
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onHistory();
                  }}
                >
                  <HistoryIcon />
                  <span>History</span>
                  {savedCount > 0 && (
                    <span className="account-menu-count" aria-label={`${savedCount} saved hunts`}>
                      {savedCount}
                    </span>
                  )}
                </button>
                <button
                  className="account-menu-item account-menu-item-danger"
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onSignOut();
                  }}
                >
                  <LogoutIcon />
                  <span>Logout</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <button className="btn btn-accent btn-sm" type="button" onClick={onSignIn}>
            <GoogleMark />
            Sign in
          </button>
        )}
      </nav>
    </header>
  );
}

function HistoryIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.2M3.5 4v4.2h4.2M12 7.5V12l3 1.8"
      />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M14.5 4.5h3.2a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-3.2M9.5 16l-4-4 4-4M5.5 12h10"
      />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M20.7 14.6A8.9 8.9 0 0 1 9.4 3.3a1 1 0 0 0-1.3-1.2A10 10 0 1 0 21.9 15.9a1 1 0 0 0-1.2-1.3z"
      />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="4.6" fill="currentColor" />
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M12 1.6v2.5M12 19.9v2.5M1.6 12h2.5M19.9 12h2.5M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M19.4 4.6l-1.8 1.8M6.4 17.6l-1.8 1.8" />
      </g>
    </svg>
  );
}

function GoogleMark() {
  return (
    <svg className="google-mark" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path
        fill="#EA4335"
        d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.6 30.2 0 24 0 14.6 0 6.4 5.4 2.5 13.2l7.8 6.1C12.2 13.2 17.6 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.5 24.5c0-1.7-.2-3.4-.5-5H24v9.5h12.6c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7.1-10.1 7.1-17.6z"
      />
      <path
        fill="#FBBC05"
        d="M10.3 28.7A14.7 14.7 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.8-6.1A24 24 0 0 0 0 24c0 3.9.9 7.6 2.5 10.8l7.8-6.1z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.5-4.9 2.4-8.3 2.4-6.4 0-11.8-3.7-13.7-9.8l-7.8 6.1C6.4 42.6 14.6 48 24 48z"
      />
    </svg>
  );
}

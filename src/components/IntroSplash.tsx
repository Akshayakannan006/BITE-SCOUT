import { useEffect, useRef, useState } from "react";
import HoloMosaic from "./HoloMosaic";
import { BiteScoutLogo } from "./BiteScoutLogo";
import type { Theme } from "../hooks/useTheme";

const FADE_MS = 480;

interface IntroSplashProps {
  theme: Theme;
  onEnter: () => void;
}

export function IntroSplash({ theme, onEnter }: IntroSplashProps) {
  const [leaving, setLeaving] = useState(false);
  const enteredRef = useRef(false);

  const leave = () => {
    if (enteredRef.current) return;
    enteredRef.current = true;
    setLeaving(true);
    window.setTimeout(onEnter, FADE_MS);
  };

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const light = theme === "light";

  return (
    <div className={`splash${leaving ? " splash-leaving" : ""}`} data-theme={theme}>
      <div className="splash-mesh" aria-hidden="true">
        <HoloMosaic
          color={light ? "#94173a" : "#170a18"}
          metalColor={light ? "#ffdfb9" : "#e3c6e8"}
          spectrum={light ? "warm" : "plum"}
          tileSize={1.15}
          gap={0.07}
          roundness={0.16}
          bevel={0.42}
          scatter={0.34}
          tilt={0.4}
          swirl={1.1}
          ripple={0.7}
          bands={1.5}
          intensity={1.3}
          saturation={light ? 0.35 : 0.8}
          glitter={0.9}
          sheen={0.9}
          grain={0.07}
          speed={0.55}
          variation={7}
          fade={0}
          intro
          lightMode={false}
        />
      </div>

      <div className="splash-veil" aria-hidden="true" />

      <div className="splash-center">
        <p className="splash-kicker">Budget first hangout scouting</p>
        <BiteScoutLogo className="splash-logo" withWordmark onDark />
        <p className="splash-line">Tell us the budget. We will find the place.</p>

        <button className="splash-enter" type="button" onClick={leave} autoFocus>
          Start
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M4 12h15M13 6l6 6-6 6"
            />
          </svg>
        </button>
      </div>
    </div>
  );
}

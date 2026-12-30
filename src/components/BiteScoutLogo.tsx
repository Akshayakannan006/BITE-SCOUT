import "./BiteScoutLogo.css";

interface BiteScoutLogoProps {
  className?: string;
  /** Show the BITE SCOUT wordmark under the mark. */
  withWordmark?: boolean;
  /** Kept for compatibility; the artwork always includes the route. */
  withRoute?: boolean;
  /** Always use the peach artwork for dark or wine backgrounds. */
  onDark?: boolean;
}

/**
 * BITESCOUT lockup from the supplied artwork: serif B and S around a line-art
 * storefront, a map pin and a walking route.
 * Light mode uses the wine red artwork, dark mode uses the peach artwork.
 * The wordmark is shown only when `withWordmark` is set.
 */
export function BiteScoutLogo({
  className = "",
  withWordmark = false,
  onDark = false,
}: BiteScoutLogoProps) {
  const variant = withWordmark ? "logo" : "logo-mark";
  return (
    <span
      className={`bs-logo${onDark ? " bs-logo-on-dark" : ""}${className ? ` ${className}` : ""}`}
      role="img"
      aria-label="BITESCOUT"
    >
      <img
        className="bs-logo-light"
        src={`/${variant}-light.png`}
        alt=""
        width={720}
        height={withWordmark ? 578 : 513}
        draggable={false}
      />
      <img
        className="bs-logo-dark"
        src={`/${variant}-dark.png`}
        alt=""
        width={720}
        height={withWordmark ? 578 : 513}
        draggable={false}
      />
    </span>
  );
}

export default BiteScoutLogo;

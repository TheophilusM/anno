/*
 * Module: AnnoMark
 * Purpose: the logo, inline, so it takes the colour of whatever it sits on.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * One orbit with a marker on it: a year, and where you are in it. Same
 * geometry as public/icons/icon.svg - change both together or they drift.
 */

export function AnnoMark({
  size = 28,
  plate = true,
}: {
  size?: number;
  /** With the navy tile behind it, as on the icon. Without, for use on navy. */
  plate?: boolean;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 1024 1024" aria-hidden focusable="false">
      {plate && <rect width="1024" height="1024" rx="225.28" fill="var(--primary)" />}
      <g transform="rotate(-32 512 512)">
        <ellipse
          cx="512"
          cy="512"
          rx="350"
          ry="192"
          fill="none"
          stroke="currentColor"
          strokeWidth="49"
        />
        <circle cx="463.289" cy="321.869" r="69" fill="var(--warning)" />
      </g>
    </svg>
  );
}

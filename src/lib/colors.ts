/*
 * Module: colors
 * Purpose: the semantic colours that are passed as values, not classes.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Same palette as the portals, kept under the RedSphere name so it is
 * recognisable when it travels between repos.
 */

export const REDSPHERE_THEME = {
  PRIMARY: "#1A2E5A",
  SUCCESS: "#279137",
  WARNING: "#E39E09",
  INFO: "#3185D9",
  MUTED: "#E4E8F0",
  SLATE_TEXT: "#69839B",
  ROSE: "#E11D48",
  EMERALD: "#10B981",
} as const;

/** One accent per item kind, used on chips, rails and the month grid. */
export const KIND_COLOR: Record<string, string> = {
  celebration: "#C2410C",
  trip: "#3185D9",
  project: "#7C3AED",
  milestone: "#10B981",
  money: "#E39E09",
  routine: "#69839B",
};

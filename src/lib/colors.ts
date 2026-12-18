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
  PRIMARY: "var(--primary)",
  SUCCESS: "var(--success)",
  WARNING: "var(--warning)",
  INFO: "var(--info)",
  MUTED: "#E4E8F0",
  SLATE_TEXT: "var(--muted-foreground)",
  ROSE: "var(--destructive)",
  EMERALD: "var(--success)",
} as const;

/** One accent per item kind, used on chips, rails and the month grid. */
export const KIND_COLOR: Record<string, string> = {
  celebration: "#C2410C",
  trip: "var(--info)",
  project: "#7C3AED",
  milestone: "var(--success)",
  money: "var(--warning)",
  routine: "var(--muted-foreground)",
  gift: "#DB2777",
  contribution: "#0D9488",
};

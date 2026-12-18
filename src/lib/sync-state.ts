/*
 * Module: sync-state
 * Purpose: what a finished save means, and whether a year can be left.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-18
 *
 * These two rules used to sit inside the provider, where nothing could reach
 * them, and both have been wrong in ways nobody saw: a year that could not
 * save silently locked every other year behind it. They are decisions about
 * state rather than state itself, so they belong out here where a test can
 * ask them questions.
 */

import { YearConflict } from "./drive";

export type Sync = "idle" | "saving" | "saved" | "error" | "conflict";

export type SaveOutcome = {
  sync: Sync;
  error: string | null;
  /** This copy is behind a newer one, rather than merely unsaved. */
  stale: boolean;
};

export function afterFailure(e: unknown): SaveOutcome {
  const behind = e instanceof YearConflict;
  return {
    sync: behind ? "conflict" : "error",
    error: e instanceof Error ? e.message : "Could not save this year.",
    stale: behind,
  };
}

export function afterSuccess(): SaveOutcome {
  return { sync: "saved", error: null, stale: false };
}

/*
 * Leaving a year saves it first. A stale year can never pass that test, and
 * refusing to move stranded the whole year picker behind it. Its edits are
 * already kept as a draft, so moving on costs nothing. An ordinary save
 * error still holds the year, because that one does clear on a retry.
 */
export function mayLeave(saved: boolean, stale: boolean): { ok: boolean; error: string | null } {
  if (saved || stale) return { ok: true, error: null };
  return {
    ok: false,
    error: "This year could not be saved, so it stayed open. Retry the save, then switch.",
  };
}

/*
 * Module: duplicate
 * Purpose: what a new plan inherits from the one it was copied from.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-18
 *
 * The first version dropped every checklist deadline, because they were set
 * against the original's date and would have arrived already past. Keeping
 * the spacing instead is what the person meant: a step three weeks before
 * last year's trip is three weeks before this year's.
 */

import type { ChecklistEntry, Item } from "./types";

const DAY = 86_400_000;

function shift(from: string, due: string, to: string): string | null {
  const offset = Date.parse(due) - Date.parse(from);
  if (!Number.isFinite(offset)) return null;
  const moved = new Date(Date.parse(to) + offset);
  return Number.isNaN(moved.getTime()) ? null : moved.toISOString().slice(0, 10);
}

/**
 * The original's steps, none of them ticked, each keeping its distance from
 * the plan's own date. A step loses its deadline only when there is nothing
 * to measure it against.
 */
export function copySteps(from: Item, toDate: string): ChecklistEntry[] {
  return from.checklist.map((t) => ({
    id: t.id,
    text: t.text,
    done: false,
    due: t.due && from.date && toDate ? shift(from.date, t.due, toDate) : null,
  }));
}

/** How many days apart two plans are, for anything that wants to say so. */
export function gapInDays(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY);
}

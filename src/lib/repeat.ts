/*
 * Module: repeat
 * Purpose: things that do not stop at the end of the year they started in.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * A proper system would run a job on New Year's Eve and write next year's
 * copies. There is no server here to run one, so the same work happens the
 * moment a year is opened: look back at the years that already exist, find
 * what repeats, and write into this year whatever is missing.
 *
 * Copies rather than projections, deliberately. A projected occurrence that
 * only exists in memory has to be special-cased by every edit, tick, budget
 * line, calendar push and share in the app, and one of them would eventually
 * forget. A real item needs none of that - it is just an item, and the thing
 * it came from is recorded on it.
 *
 * Only forwards. A birthday added in 2027 does not retrospectively appear in
 * 2026, because nothing happened in 2026 and inventing it would be a lie
 * about the past.
 */

import { newId, type Item } from "./types";

export const REPEATS = {
  none: { label: "Does not repeat", hint: "It happens once and that is that." },
  yearly: { label: "Every year", hint: "Birthdays, renewals, the anniversary." },
  monthly: { label: "Every month", hint: "Rent, subscriptions, the standing order." },
} as const;

export type Repeat = keyof typeof REPEATS;
export const REPEAT_KEYS = Object.keys(REPEATS) as Repeat[];

/** What ties every copy back to the one it was made from. */
export function seriesOf(item: Item): string {
  return item.seriesId ?? item.id;
}

function shift(date: string, year: number, month?: number): string | null {
  const [, m = "01", d = "01"] = date.split("-");
  const mm = month ?? Number(m);
  const day = Number(d);

  /*
   * The 31st of a month that has 30 days, and the 29th of February in a year
   * that has 28. Pulling back to the last real day of the month is what a
   * person means by "the 31st, every month" - skipping it outright would
   * quietly drop the rent in April.
   */
  const last = new Date(Date.UTC(year, mm, 0)).getUTCDate();
  const safe = Math.min(day, last);
  return `${year}-${String(mm).padStart(2, "0")}-${String(safe).padStart(2, "0")}`;
}

/**
 * The dates this item should also fall on inside `year`. Empty for an item
 * that does not repeat, and for a year before the item's own.
 */
export function datesIn(item: Item, year: number): string[] {
  const repeat = item.repeat ?? "none";
  if (repeat === "none") return [];

  const home = Number(item.date.slice(0, 4));
  if (year < home) return [];

  if (repeat === "yearly") {
    if (year === home) return [];
    const d = shift(item.date, year);
    return d ? [d] : [];
  }

  // Monthly starts the month after the original and runs to the year's end.
  const from = year === home ? Number(item.date.slice(5, 7)) + 1 : 1;
  const out: string[] = [];
  for (let m = from; m <= 12; m++) {
    const d = shift(item.date, year, m);
    if (d) out.push(d);
  }
  return out;
}

/**
 * A fresh copy for a later date. Nothing of the original's plumbing comes
 * with it - not the calendar event, not the share, and not the ticks. Last
 * year's rent being paid says nothing about this year's.
 */
export function copyFor(item: Item, date: string): Item {
  const now = new Date().toISOString();
  return {
    ...item,
    id: newId(),
    seriesId: seriesOf(item),
    date,
    end: null,
    spent: 0,
    checklist: item.checklist.map((c) => ({ ...c, id: newId("c"), done: false })),
    links: [],
    related: [],
    calendarEventId: undefined,
    sharedEventId: undefined,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Everything missing from `year`, given the items of the years before it.
 * Matched on series and date, so opening the same year twice adds nothing the
 * second time.
 */
export function missingIn(year: number, existing: Item[], earlier: Item[]): Item[] {
  const have = new Set(existing.map((i) => `${seriesOf(i)}|${i.date}`));
  const out: Item[] = [];

  // Newest first, so a series that was edited last year carries the edit
  // rather than whatever it said when it started.
  const sources = [...earlier]
    .filter((i) => (i.repeat ?? "none") !== "none")
    .sort((a, b) => b.date.localeCompare(a.date));

  const done = new Set<string>();
  for (const source of sources) {
    const series = seriesOf(source);
    if (done.has(series)) continue;
    done.add(series);

    for (const date of datesIn(source, year)) {
      const key = `${series}|${date}`;
      if (have.has(key)) continue;
      have.add(key);
      out.push(copyFor(source, date));
    }
  }

  return out;
}

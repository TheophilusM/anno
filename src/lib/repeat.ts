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

import { addDays, differenceInCalendarDays, formatISO, parseISO } from "date-fns";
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

function shift(date: string, year: number, month?: number): string {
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

  const anchor = item.repeatAnchor ?? item.date;
  if (repeat === "yearly") {
    if (year === home) return [];
    const d = shift(anchor, year);
    return item.repeatUntil && d > item.repeatUntil ? [] : [d];
  }

  // Monthly starts the month after the original and runs to the year's end.
  const from = year === home ? Number(item.date.slice(5, 7)) + 1 : 1;
  const out: string[] = [];
  for (let m = from; m <= 12; m++) {
    const d = shift(anchor, year, m);
    if (item.repeatUntil && d > item.repeatUntil) break;
    out.push(d);
  }
  return out;
}

function offset(from: string, to: string, value?: string | null) {
  if (!value) return null;
  const days = differenceInCalendarDays(parseISO(value), parseISO(from));
  return formatISO(addDays(parseISO(to), days), { representation: "date" });
}

/**
 * A fresh copy for a later date. Nothing of the original's plumbing comes
 * with it - not the calendar event, not the share, and not the ticks. Last
 * year's rent being paid says nothing about this year's.
 */
export function copyFor(item: Item, date: string): Item {
  const now = new Date().toISOString();
  const source = { ...item, ...item.repeatDefaults };
  return {
    ...source,
    id: newId(),
    seriesId: seriesOf(item),
    repeatDefaults: undefined,
    repeatAnchor: item.repeatAnchor ?? source.date,
    date,
    end: offset(source.date, date, source.end),
    spent: 0,
    setAside: 0,
    settled: false,
    paymentDue: offset(source.date, date, source.paymentDue),
    expenses: [],
    completedAt: null,
    movedFrom: undefined,
    checklist: item.checklist.map((c) => ({
      ...c, id: newId("c"), done: false, due: offset(item.date, date, c.due),
    })),
    links: [],
    related: [],
    calendarEventId: undefined,
    sharedEventId: undefined,
    sourceEventId: undefined,
    sourceCalendarId: undefined,
    createdAt: now,
    updatedAt: now,
  };
}

// Moving rent from the 1st to the 3rd still fills the same month's slot.
export function skipKey(item: Item, date = item.date): string {
  return seriesOf(item) + "|" + date.slice(0, item.repeat === "monthly" ? 7 : 4);
}

export function latest(items: Item[]) {
  const sources = new Map<string, Item>();
  for (const item of items) {
    if ((!item.repeat || item.repeat === "none") && !item.seriesId && !item.repeatUntil) continue;
    const id = seriesOf(item);
    const previous = sources.get(id);
    const version = item.seriesChangedAt ?? "";
    const known = previous?.seriesChangedAt ?? "";
    if (!previous || known < version || (known === version && previous.date < item.date)) {
      sources.set(id, item);
    }
  }
  return sources;
}

export function missingIn(year: number, existing: Item[], earlier: Item[], skipped: string[] = []): Item[] {
  /*
   * A plan with no date is not an occurrence of anything, so it has no key
   * and skipKey would slice undefined. Someday items and half-filled drafts
   * both land here.
   */
  const have = new Set([...skipped, ...existing.filter((i) => i.date).map((i) => skipKey(i))]);
  const local = latest(existing);
  const out: Item[] = [];
  for (const [id, source] of latest(earlier)) {
    // An occurrence edited or stopped here takes precedence over an older file.
    const current = local.get(id);
    if (current && current.id !== source.id) continue;
    for (const date of datesIn(source, year)) {
      const key = skipKey(source, date);
      if (have.has(key) || source.repeatSkipped?.includes(key)) continue;
      out.push(copyFor(source, date));
    }
  }
  return out;
}

export function expandMonthly(items: Item[], skipped: string[] = []): Item[] {
  const monthly = items.find((i) => i.repeat === "monthly");
  if (!monthly) return items;
  const fresh = missingIn(Number(monthly.date.slice(0, 4)), items, items, skipped);
  return fresh.length ? [...items, ...fresh] : items;
}

export function skipOccurrence(items: Item[], id: string): Item[] {
  const item = items.find((i) => i.id === id);
  const rest = items.filter((i) => i.id !== id);
  if (!item?.repeat || item.repeat === "none") return rest;
  return rest.map((i) => seriesOf(i) === seriesOf(item)
    ? { ...i, repeatSkipped: [...(i.repeatSkipped ?? []), skipKey(item)] }
    : i);
}

const fields = ["kind", "title", "date", "end", "where", "time", "minutes", "category",
  "weight", "budget", "people", "note", "remind"] as const;

export function updateOccurrence(item: Item, patch: Partial<Item>): Item {
  const edited = { ...item, ...patch, updatedAt: new Date().toISOString() };
  // Where it was, so the review can tell a plan that held from one that moved.
  if (patch.date && item.date && patch.date !== item.date && !item.movedFrom) {
    edited.movedFrom = item.date;
  }
  if (!item.repeat || item.repeat === "none") return edited;
  const defaults = { ...item.repeatDefaults };
  for (const field of fields) {
    if (field in patch && !(field in defaults) && JSON.stringify(patch[field]) !== JSON.stringify(item[field])) {
      Object.assign(defaults, { [field]: item[field] ?? null });
    }
  }
  return { ...edited, repeatAnchor: item.repeatAnchor ?? item.date, repeatDefaults: defaults };
}

function keepOccurrence(item: Item, linked?: Set<string>) {
  return (item.updatedAt !== item.createdAt && item.updatedAt !== item.seriesChangedAt)
    || item.repeatDefaults || item.spent || item.setAside || item.settled || item.paymentDue || item.completedAt || item.expenses?.length
    || item.calendarEventId || item.sourceEventId || item.sharedEventId || item.links.length
    || item.related?.length || item.checklist.some((c) => c.done) || linked?.has(item.id);
}

function afterCutoff(item: Item, linked?: Set<string>): Item[] {
  if (!keepOccurrence(item, linked)) return [];
  return [{
    ...item, repeat: "none", seriesId: undefined, repeatAnchor: undefined, seriesChangedAt: undefined,
    repeatUntil: undefined, repeatDefaults: undefined, repeatSkipped: undefined,
  }];
}

export function endSeries(items: Item[], id: string, linked?: Set<string>): Item[] {
  const last = items.find((i) => i.id === id);
  if (!last) return items;
  const now = new Date().toISOString();
  return items.flatMap((i): Item[] => {
    if (seriesOf(i) !== seriesOf(last)) return [i];
    if (i.date > last.date) return afterCutoff(i, linked);
    return [{ ...i, seriesChangedAt: now, repeatUntil: last.date, repeat: i.id === id ? "none" : i.repeat }];
  });
}

function reviseCopy(item: Item, source: Item) {
  const template = { ...source, ...source.repeatDefaults };
  const next = { ...item, repeatAnchor: template.repeatAnchor, seriesChangedAt: source.seriesChangedAt };
  for (const field of fields) Object.assign(next, { [field]: template[field] });
  next.date = shift(
    template.repeatAnchor ?? template.date,
    Number(item.date.slice(0, 4)),
    source.repeat === "monthly" ? Number(item.date.slice(5, 7)) : undefined,
  );
  next.end = offset(template.date, next.date, template.end);
  if (next.date !== item.date) {
    next.checklist = item.checklist.map((c) => ({ ...c, due: offset(item.date, next.date, c.due) }));
  }
  return next;
}

export function updateSeries(items: Item[], id: string, patch: Partial<Item>, linked?: Set<string>): Item[] {
  const first = items.find((i) => i.id === id);
  if (!first) return items;
  const changing = patch.repeat !== undefined && patch.repeat !== first.repeat;
  const rows = changing ? endSeries(items, id, linked) : items;
  const anchor = changing || (patch.date && patch.date !== first.date)
    ? patch.date ?? first.date
    : first.repeatAnchor ?? first.date;
  const now = new Date().toISOString();
  const edited = { ...first, ...patch, repeatAnchor: anchor, repeatDefaults: undefined, seriesChangedAt: now };
  if (changing) edited.repeatUntil = patch.repeat === "none" ? edited.date : null;
  return rows.map((i) => {
    if (i.id === id) return { ...edited, updatedAt: now };
    if (seriesOf(i) !== seriesOf(first) || i.date < first.date) return i;
    return reviseCopy(i, edited);
  });
}

// An already opened future year may contain copies made before a series ended.
export function reconcileSeries(items: Item[], earlier: Item[], linked?: Set<string>): Item[] {
  const prior = latest(earlier);
  let changed = false;
  const result = items.flatMap((item): Item[] => {
    const source = prior.get(seriesOf(item));
    if (!source || (item.seriesChangedAt ?? "") >= (source.seriesChangedAt ?? "")) return [item];
    if (source.repeat !== item.repeat || (source.repeatUntil && item.date > source.repeatUntil)) {
      changed = true;
      return afterCutoff(item, linked);
    }
    if (keepOccurrence(item)) return [item];
    changed = true;
    return [reviseCopy(item, source)];
  });
  return changed ? result : items;
}

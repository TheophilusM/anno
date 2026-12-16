import { format, parseISO, differenceInCalendarDays } from "date-fns";
import type { Item } from "./types";

export const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function day(iso: string): Date {
  return parseISO(iso);
}

export function money(n: number | null | undefined): string {
  if (!n) return "-";
  return "$" + n.toLocaleString();
}

export function whenLabel(item: Item): string {
  const start = day(item.date);
  if (!item.end) return format(start, "d MMM");
  return `${format(start, "d MMM")} to ${format(day(item.end), "d MMM")}`;
}

export function nights(item: Item): number {
  if (!item.end) return 0;
  return Math.max(0, differenceInCalendarDays(day(item.end), day(item.date)));
}

export function progress(item: Item) {
  if (!item.checklist.length) return null;
  const done = item.checklist.filter((c) => c.done).length;
  return {
    done,
    total: item.checklist.length,
    pct: Math.round((done / item.checklist.length) * 100),
  };
}

/**
 * The word shown on a detail page's status pill. It is derived rather than
 * stored, because a plan item has no state of its own worth keeping - it is
 * either behind you, close enough to act on, or just a decision for later.
 */
export function itemStatus(item: Item, today = new Date()): string {
  const end = day(item.end ?? item.date);
  if (differenceInCalendarDays(end, today) < 0) return "Done";
  const p = progress(item);
  if (p && p.done === p.total && p.total > 0) return "Ready";
  const away = differenceInCalendarDays(day(item.date), today);
  if (away <= 0) return "Happening";
  if (away <= 30) return "Due soon";
  return "Planned";
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

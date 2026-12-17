/*
 * Module: format
 * Purpose: turn stored values into the words a person would use for them.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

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

/*
 * The currencies somebody planning a year here actually uses. Not a list of
 * every ISO code: a long dropdown to find your own money in is worse than a
 * short one plus an issue asking for yours.
 */
export const CURRENCIES = {
  USD: { symbol: "$", label: "US dollar" },
  ZWG: { symbol: "ZiG ", label: "Zimbabwe gold" },
  ZAR: { symbol: "R", label: "South African rand" },
  GBP: { symbol: "\u00a3", label: "Pound sterling" },
  EUR: { symbol: "\u20ac", label: "Euro" },
  KES: { symbol: "KSh ", label: "Kenyan shilling" },
  NGN: { symbol: "\u20a6", label: "Nigerian naira" },
} as const;

export type CurrencyCode = keyof typeof CURRENCIES;
export const CURRENCY_KEYS = Object.keys(CURRENCIES) as CurrencyCode[];

/*
 * money() is called from about forty places, most of them deep inside a row
 * that has no business knowing about settings. Threading the currency through
 * all of them would be noise, so the provider sets it here when a year loads
 * and this holds it. Setting it is idempotent and happens before anything
 * renders, so there is no frame where the old symbol is on screen.
 */
let symbol: string = CURRENCIES.USD.symbol;

export function setCurrency(code: string | undefined) {
  symbol = CURRENCIES[(code ?? "USD") as CurrencyCode]?.symbol ?? CURRENCIES.USD.symbol;
}

export function currencySymbol(): string {
  return symbol;
}

export function money(n: number | null | undefined, showZero = false, currency?: string): string {
  if (n == null || (!n && !showZero)) return "-";
  const amount = Math.round(Math.abs(n) * 100) / 100;
  const decimals = Number.isInteger(amount) ? 0 : 2;
  const sign = n < 0 && amount ? "-" : "";
  const prefix = currency ? CURRENCIES[currency as CurrencyCode]?.symbol ?? currency + " " : symbol;
  return sign + prefix + amount.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** "2.30pm" from "14:30". Nobody writes 14:30 on a reminder to themselves. */
export function clock(time: string): string {
  const [h = "0", m = "00"] = time.split(":");
  const hour = Number(h);
  const suffix = hour < 12 ? "am" : "pm";
  const shown = hour % 12 === 0 ? 12 : hour % 12;
  return m === "00" ? `${shown}${suffix}` : `${shown}.${m}${suffix}`;
}

export function whenLabel(item: Item): string {
  if (!item.date) return "Someday";
  const start = day(item.date);
  if (item.end && item.end.slice(0, 4) !== item.date.slice(0, 4)) {
    return format(start, "d MMM yyyy") + " to " + format(day(item.end), "d MMM yyyy");
  }
  if (item.end) return `${format(start, "d MMM")} to ${format(day(item.end), "d MMM")}`;
  if (item.time) return `${format(start, "d MMM")}, ${clock(item.time)}`;
  return format(start, "d MMM");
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

export function itemStatus(item: Item, today = new Date()): string {
  if (item.completedAt) return "Done";
  const open = item.checklist.filter((c) => !c.done);
  if (open.some((c) => c.due && differenceInCalendarDays(day(c.due), today) < 0)) return "Overdue";
  if (!item.date) return "Someday";
  const end = day(item.end ?? item.date);
  if (differenceInCalendarDays(end, today) < 0) {
    // A past birthday is history. An unpaid bill still needs a decision.
    return open.length || item.category === "task" || item.category === "project" || item.category === "goal"
      ? "Overdue"
      : "Past";
  }
  const away = differenceInCalendarDays(day(item.date), today);
  if (away <= 0) return "Happening";
  if (item.checklist.length && !open.length) return "Ready";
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

/*
 * Module: ahead
 * Purpose: what the next few weeks actually hold, counted from what is already recorded.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-19
 *
 * Anno answers "what have I planned" and "can I afford it" well enough. This
 * is for the question underneath both: what have I not noticed. Everything
 * here is counted from plans, their deadlines and their payments, so it needs
 * no key, no network and no model - the figures are the same ones the rest of
 * the app shows, which is the point.
 *
 * The window does not respect the year boundary, so this reads every year
 * file rather than only the open one. On 20 December a payment due on 5
 * January is nineteen days away and lives in the next year's file.
 */

import type { Item, YearPlan } from "./types";
import { isSomeday } from "./year-view";
import { funding, paymentDate, unpaid } from "./payment";

export const WINDOWS = [30, 60, 90] as const;
export type Window = (typeof WINDOWS)[number];

/** Money owed in one currency. Two currencies never share a total. */
export type Owed = {
  currency: string;
  due: number;
  saved: number;
  shortfall: number;
  /** The plans the total is made of, soonest payment first. */
  items: Item[];
};

export type Ahead = {
  plans: Item[];
  /** Open checklist deadlines falling inside the window. */
  tasks: { item: Item; due: string }[];
  /** What is owed, kept apart by currency, the open year's first. */
  owed: Owed[];
  /*
   * Which file each plan came from. A plan reached from here may live in a
   * neighbouring year, and opening it without saying which year would look
   * in the wrong file and find nothing.
   */
  yearOf: Map<Item, number>;
};

const within = (day: string, from: string, to: string) => day >= from && day <= to;

function horizon(today: string, days: number): string {
  const end = new Date(Date.parse(today) + days * 86_400_000);
  return end.toISOString().slice(0, 10);
}

/*
 * The same rule Review and Forecast go by. An undated intention counts once a
 * payment date is on it, and a finished activity still counts while it owes
 * money - the trip being over does not settle the balance.
 */
const owes = (i: Item) => (!isSomeday(i) || !!i.paymentDue) && unpaid(i) > 0;

const currencyOf = (plan: YearPlan) => plan.currency ?? "USD";

/**
 * Everything landing between today and `days` ahead, across every year held.
 * Plans already finished are left out of the activity counts: the point there
 * is what is still to come. Money is counted whether or not the plan is done.
 */
export function lookingAhead(plan: YearPlan, others: YearPlan[], today: string, days: Window): Ahead {
  const to = horizon(today, days);
  const years = [plan, ...others.filter((p) => p.year !== plan.year)];
  const yearOf = new Map<Item, number>();
  for (const p of years) for (const i of p.items) yearOf.set(i, p.year);
  const coming = years.flatMap((p) => p.items).filter((i) => !isSomeday(i) && !i.completedAt);

  /*
   * A plan counts if it starts in the window or is already running through
   * it. A trip that began last week is still something the next fortnight
   * has to accommodate.
   */
  const plans = coming
    .filter((i) => i.date && i.date <= to && (i.end ?? i.date) >= today)
    .sort((a, b) => a.date.localeCompare(b.date));

  const tasks = coming
    .flatMap((i) => i.checklist
      .filter((t) => !t.done && t.due && within(t.due, today, to))
      .map((t) => ({ item: i, due: t.due! })))
    .sort((a, b) => a.due.localeCompare(b.due));

  const totals = new Map<string, Owed>();
  for (const year of years) {
    const currency = currencyOf(year);
    for (const item of year.items) {
      if (!owes(item) || !within(paymentDate(item), today, to)) continue;
      const row = totals.get(currency) ?? { currency, due: 0, saved: 0, shortfall: 0, items: [] };
      row.due += unpaid(item);
      row.saved += funding(item).saved;
      row.shortfall += funding(item).needed;
      row.items.push(item);
      totals.set(currency, row);
    }
  }

  const owed = [...totals.values()]
    .map((row) => ({
      ...row,
      due: row.due / 100,
      saved: row.saved / 100,
      shortfall: row.shortfall / 100,
      items: row.items.sort((a, b) => paymentDate(a).localeCompare(paymentDate(b))),
    }))
    .sort((a, b) => (a.currency === currencyOf(plan) ? -1 : b.currency === currencyOf(plan) ? 1 : a.currency.localeCompare(b.currency)));

  return { plans, tasks, owed, yearOf };
}

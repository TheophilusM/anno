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
 */

import type { Item, YearPlan } from "./types";
import { isSomeday } from "./year-view";
import { funding, paymentDate, unpaid } from "./payment";

export const WINDOWS = [30, 60, 90] as const;
export type Window = (typeof WINDOWS)[number];

export type Ahead = {
  plans: Item[];
  /** Open checklist deadlines falling inside the window. */
  tasks: { item: Item; due: string }[];
  /** Money owed inside the window, and what is already behind it. */
  due: number;
  saved: number;
  shortfall: number;
};

const within = (day: string, from: string, to: string) => day >= from && day <= to;

function horizon(today: string, days: number): string {
  const end = new Date(Date.parse(today) + days * 86_400_000);
  return end.toISOString().slice(0, 10);
}

/**
 * Everything landing between today and `days` ahead, across the years given.
 * Plans already finished are left out: the point is what is still to come.
 */
export function lookingAhead(plan: YearPlan, visiting: Item[], today: string, days: Window): Ahead {
  const to = horizon(today, days);
  const all = [...plan.items, ...visiting].filter((i) => !isSomeday(i) && !i.completedAt);

  /*
   * A plan counts if it starts in the window or is already running through
   * it. A trip that began last week is still something the next fortnight
   * has to accommodate.
   */
  const plans = all
    .filter((i) => i.date && i.date <= to && (i.end ?? i.date) >= today)
    .sort((a, b) => a.date.localeCompare(b.date));

  const tasks = all
    .flatMap((i) => i.checklist
      .filter((t) => !t.done && t.due && within(t.due, today, to))
      .map((t) => ({ item: i, due: t.due! })))
    .sort((a, b) => a.due.localeCompare(b.due));

  // Money is counted on what is owed, not on what a plan is worth.
  const owing = all.filter((i) => unpaid(i) > 0 && within(paymentDate(i), today, to));
  const due = owing.reduce((sum, i) => sum + unpaid(i), 0) / 100;
  const saved = owing.reduce((sum, i) => sum + funding(i).saved, 0) / 100;
  const shortfall = owing.reduce((sum, i) => sum + funding(i).needed, 0) / 100;

  return { plans, tasks, due, saved, shortfall };
}

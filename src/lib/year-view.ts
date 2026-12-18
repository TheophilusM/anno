/*
 * Module: year-view
 * Purpose: the months occupied by each plan, upcoming dates, open preparations
 *          and the things with no date at all.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

import { cents, paymentDate, unpaid } from "./payment";
import type { Item, YearPlan } from "./types";

/*
 * A plan with no date. Not everything you mean to do this year arrives with a
 * day attached - repaint the kitchen, see Mum more, finally sort the loft -
 * and forcing a date on those either invents a deadline you did not agree to
 * or keeps them out of the year entirely. They are part of the plan, so they
 * are in the file; they are just not on the calendar.
 */
export function isSomeday(item: Item): boolean {
  return !item.date;
}

export function acrossYears(year: number, others: YearPlan[]) {
  const sources = new Map<Item, number>();
  for (const source of others) {
    for (const item of source.items) {
      const active = item.date && item.date <= year + "-12-31" && (item.end ?? item.date) >= year + "-01-01";
      const due = !item.completedAt && item.checklist.some((t) => !t.done && t.due?.startsWith(year + "-"));
      const payment = unpaid(item) > 0 && paymentDate(item).startsWith(year + "-");
      if (active || due || payment) sources.set(item, source.year);
    }
  }
  return sources;
}

// The full cost belongs to the start month, including spending recorded later.
export function planCosts(items: Item[], monthKey?: string) {
  let budget = 0, spent = 0;
  for (const item of items) {
    if (monthKey && !item.date.startsWith(monthKey)) continue;
    budget += cents(item.budget);
    spent += cents(item.spent);
  }
  return { budget: budget / 100, spent: spent / 100 };
}

export function monthsOf(year: number, plans: Item[]) {
  const items = plans.filter((i) => !isSomeday(i)).sort((a, b) => a.date.localeCompare(b.date));
  const outstanding = plans.filter((i) => unpaid(i) > 0 && paymentDate(i))
    .sort((a, b) => paymentDate(a).localeCompare(paymentDate(b)));
  const deadlines = nextTasks(plans).filter(({ task }) => task.due);
  return Array.from({ length: 12 }, (_, index) => {
    const key = `${year}-${String(index + 1).padStart(2, "0")}`;
    const active = items.filter((i) => i.date.slice(0, 7) <= key && (i.end ?? i.date).slice(0, 7) >= key);
    // A trip can occupy two months. Its cost only belongs to the first.
    const starts = active.filter((i) => i.date.startsWith(key));
    const preparation = deadlines.filter(({ due }) => due.startsWith(key));
    return {
      key,
      active,
      preparation,
      payments: outstanding.filter((i) => paymentDate(i).startsWith(key)),
      continuing: active.length - starts.length,
      budget: planCosts(starts).budget,
    };
  });
}

export type MonthEntry = {
  source: number;
  currency: string;
  activity: "Starts" | "Ongoing" | null;
  tasks: { due: string; text: string }[];
  payment: string | null;
  first: string;
};

export function monthEntries(plan: YearPlan, others: YearPlan[], index: number) {
  const sources = acrossYears(plan.year, others);
  const currencies = new Map([plan, ...others].map(p => [p.year, p.currency ?? "USD"]));
  const month = monthsOf(plan.year, [...plan.items, ...sources.keys()])[index]!;
  // Copies in different year files can have the same id.
  const entries = new Map<Item, MonthEntry>();
  function entry(item: Item, date: string) {
    const existing = entries.get(item);
    if (existing) {
      if (date < existing.first) existing.first = date;
      return existing;
    }
    const source = sources.get(item) ?? plan.year;
    const row: MonthEntry = {
      source, currency: currencies.get(source)!, activity: null, tasks: [], payment: null, first: date,
    };
    entries.set(item, row);
    return row;
  }
  for (const item of month.active) {
    entry(item, item.date).activity = item.date.startsWith(month.key) ? "Starts" : "Ongoing";
  }
  for (const { item, due, task } of month.preparation) {
    entry(item, due).tasks.push({ due, text: task.text });
  }
  for (const item of month.payments) {
    const date = paymentDate(item);
    entry(item, date).payment = date;
  }
  const items = [...entries.keys()].sort((a, b) => entries.get(a)!.first.localeCompare(entries.get(b)!.first));
  return { key: month.key, entries, items };
}

export function upcoming(plans: Item[], today: string) {
  return plans
    .filter((i) => !i.completedAt && !isSomeday(i) && (i.end ?? i.date) >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""));
}

/** Undated intentions: whatever is still open first, then newest. */
export function someday(plans: Item[]) {
  return plans
    .filter(isSomeday)
    .sort((a, b) =>
      Number(!!a.completedAt) - Number(!!b.completedAt) || b.createdAt.localeCompare(a.createdAt));
}

export function nextTasks(plans: Item[]) {
  return plans.filter((i) => !i.completedAt).flatMap((item) =>
    item.checklist.filter((c) => !c.done).map((task) => {
      const due = task.due || item.date;
      // A task on an undated plan has nothing to be late against, so it sorts
      // to the end rather than reading as the most overdue thing you own.
      return { item, task, due, someday: !due };
    }),
  ).sort((a, b) => Number(a.someday) - Number(b.someday) || a.due.localeCompare(b.due));
}

/*
 * Module: whatif
 * Purpose: what a year would look like if one plan changed, before it does.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-17
 *
 * The question this answers is the one you actually ask out loud: if I push
 * the trip to June, what does that do to June? Asking it by editing the plan
 * and looking at the year means undoing the edit when the answer is no, which
 * is how people end up not asking.
 *
 * The month figures come from monthsOf, the same function the year grid reads,
 * so the before column cannot disagree with the screen behind the dialog. The
 * budget figures come from the budget's own totals for the same reason.
 */

import { addDays, differenceInCalendarDays, formatISO } from "date-fns";
import type { Item, YearPlan } from "./types";
import { day } from "./format";
import { overlaps } from "./conflicts";
import { forecast, type paySchedule } from "./forecast";
import { funding, paymentDate } from "./payment";
import { monthsOf } from "./year-view";
import { budgetLabel, totals } from "./budget";

export type MonthView = { month: number; count: number; planned: number };

export type BudgetEffect = {
  id: string;
  name: string;
  plannedBefore: number;
  plannedAfter: number;
  headroomAfter: number;
  /*
   * A monthly budget keeps the line where it was put. Moving the plan out of
   * that month does not move its money, which is nearly always a surprise.
   */
  strandedIn: number | null;
};

export type WhatIf = {
  date: string;
  end: string | null;
  budget: number;
  moved: boolean;
  costChanged: boolean;
  /** The month it leaves, when the month changes at all. */
  from: { before: MonthView; after: MonthView } | null;
  to: { before: MonthView; after: MonthView };
  yearPlanned: { before: number; after: number };
  /** Other plans touching any day in the proposed window. */
  clashes: Item[];
  /** Majors already in the month it would land in. */
  majors: Item[];
  budgets: BudgetEffect[];
};

/** The item as it would be, keeping however long it runs for. */
export function proposed(item: Item, date: string, budget: number): Item {
  const span = item.end ? differenceInCalendarDays(day(item.end), day(item.date)) : 0;
  return {
    ...item,
    date,
    end: item.end ? formatISO(addDays(day(date), span), { representation: "date" }) : null,
    budget,
  };
}

export function movedTasks(item: Item, date: string) {
  const days = differenceInCalendarDays(day(date), day(item.date));
  return item.checklist.map((task) => task.done || !task.due ? task : {
    ...task, due: formatISO(addDays(day(task.due), days), { representation: "date" }),
  });
}

function view(months: ReturnType<typeof monthsOf>, index: number): MonthView {
  const m = months[index]!;
  return { month: index, count: m.active.length, planned: m.budget };
}

export function whatIf(
  plan: YearPlan,
  item: Item,
  date: string,
  budget: number,
  /*
   * Plans from the neighbouring years that run through this one. A trip
   * starting on 31 December is in January as well, which is the rule the
   * year grid counts by - leaving these out made What if disagree with the
   * grid about how busy a month was, and miss a clash across New Year.
   * They are never edited here, and their budgets stay in their own year.
   */
  visiting: Item[] = [],
): WhatIf {
  const next = proposed(item, date, budget);
  const after = plan.items.map((i) => (i.id === item.id ? next : i));

  const monthsBefore = monthsOf(plan.year, [...plan.items, ...visiting]);
  const monthsAfter = monthsOf(plan.year, [...after, ...visiting]);

  const wasIn = Number(item.date.slice(5, 7)) - 1;
  const goesTo = Number(date.slice(5, 7)) - 1;
  const moved = date !== item.date;

  const budgets = (plan.budgets ?? [])
    .filter((b) => b.lines.some((l) => l.itemId === item.id))
    .map((b) => {
      const before = totals(b, plan.items);
      const now = totals(b, after);
      return {
        id: b.id,
        name: budgetLabel(b, plan.year),
        plannedBefore: before.planned,
        plannedAfter: now.planned,
        headroomAfter: now.headroom,
        strandedIn: b.month && b.month !== goesTo + 1 ? b.month : null,
      };
    });

  return {
    date,
    end: next.end,
    budget,
    moved,
    costChanged: budget !== item.budget,
    from: moved && wasIn !== goesTo && wasIn >= 0
      ? { before: view(monthsBefore, wasIn), after: view(monthsAfter, wasIn) }
      : null,
    to: { before: view(monthsBefore, goesTo), after: view(monthsAfter, goesTo) },
    yearPlanned: {
      before: plan.items.reduce((sum, i) => sum + i.budget, 0),
      after: after.reduce((sum, i) => sum + i.budget, 0),
    },
    clashes: overlaps(next, [...after.filter((i) => i.id !== item.id), ...visiting]),
    majors: monthsAfter[goesTo]!.active.filter((i) => i.id !== item.id && i.weight === "major"),
    budgets,
  };
}

export function compareFunding(
  plan: YearPlan, others: YearPlan[], item: Item, date: string, budget: number,
  today: string, schedule: ReturnType<typeof paySchedule>, through: number,
) {
  const { first, frequency, anchor } = schedule;
  const currency = plan.currency ?? "USD";
  function scenario(candidate: Item) {
    const changed = { ...plan, items: plan.items.map((i) => i.id === item.id ? candidate : i) };
    const result = forecast([changed, ...others], currency, today, first, frequency, through, anchor);
    const due = paymentDate(candidate);
    const outside = due > through + "-12-31";
    const own = outside
      ? forecast([{ ...plan, items: [candidate] }], currency, today, first, frequency, undefined, anchor).lines[0]
      : result.lines.find((line) => line.item === candidate);
    const needed = funding(candidate).needed;
    return {
      due, outside, needed, count: needed ? own?.count ?? 0 : null, next: own?.next ?? 0,
      combined: result.paydays[0]?.cents ?? 0, now: result.now, excluded: result.excluded,
      immediate: needed && !own?.count ? needed : 0,
    };
  }
  const before = scenario(item);
  const after = scenario(proposed(item, date, budget));
  return { before, after, change: after.next - before.next, immediateChange: after.immediate - before.immediate };
}

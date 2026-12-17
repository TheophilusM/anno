/*
 * Module: review
 * Purpose: what a year was meant to be, against what it turned out to be.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-17
 *
 * Everything here is read off the plan as it stands. Nothing is recorded for
 * the review's benefit except where a plan started out, because that is the
 * one thing the current state genuinely cannot tell you.
 *
 * The distinction that matters most: a birthday that has passed is not a
 * failure, it is a birthday. Only the things that needed you to act are
 * counted as missed, which is the same rule itemStatus uses on screen.
 */

import { differenceInCalendarDays, format } from "date-fns";
import type { Item, Kind, YearPlan } from "./types";
import { day } from "./format";
import { cents, funding, unpaid } from "./payment";
import { isSomeday } from "./year-view";

export type Outcome = "done" | "missed" | "passed" | "ahead";

/** True when nothing happens unless the person does something. */
function needsYou(item: Item): boolean {
  return (
    item.category === "task" ||
    item.category === "project" ||
    item.category === "goal" ||
    item.checklist.some((c) => !c.done)
  );
}

export function outcomeOf(item: Item, today: string): Outcome {
  if (item.completedAt) return "done";
  if ((item.end ?? item.date) >= today) return "ahead";
  return needsYou(item) ? "missed" : "passed";
}

export type Slip = { item: Item; from: string; days: number };

export type MonthRow = {
  key: string;
  month: number;
  done: number;
  missed: number;
  total: number;
  planned: number;
  spent: number;
};

export type KindRow = {
  kind: Kind;
  total: number;
  done: number;
  planned: number;
  spent: number;
};

export type Review = {
  /** Dated plans only. Someday is counted but never judged against a date. */
  total: number;
  done: number;
  missed: number;
  passed: number;
  ahead: number;
  someday: number;
  /** Of the finished ones, how many landed by the day they were meant to. */
  onTime: number;
  late: number;
  planned: number;
  spent: number;
  outstanding: number;
  toFund: number;
  settledSpend: number;
  savings: number;
  overspend: number;
  upcoming: boolean;
  slips: Slip[];
  months: MonthRow[];
  kinds: KindRow[];
  /** Whether the year still has time left to run. */
  running: boolean;
};

export function review(plan: YearPlan, today: string): Review {
  const dated = plan.items.filter((i) => !isSomeday(i));

  const counts = { done: 0, missed: 0, passed: 0, ahead: 0 };
  let onTime = 0;
  let late = 0;
  const slips: Slip[] = [];

  for (const item of dated) {
    counts[outcomeOf(item, today)] += 1;

    if (item.completedAt) {
      // Finished on or before the last day it was supposed to run.
      const finished = format(day(item.completedAt), "yyyy-MM-dd");
      if (finished <= (item.end ?? item.date)) onTime += 1;
      else late += 1;
    }

    if (item.movedFrom && item.movedFrom !== item.date) {
      slips.push({
        item,
        from: item.movedFrom,
        days: differenceInCalendarDays(day(item.date), day(item.movedFrom)),
      });
    }
  }

  // Furthest move first: a trip pushed by three months is the story of a year
  // in a way that a dentist appointment nudged by a day is not.
  slips.sort((a, b) => Math.abs(b.days) - Math.abs(a.days));

  const months: MonthRow[] = Array.from({ length: 12 }, (_, index) => {
    const key = `${plan.year}-${String(index + 1).padStart(2, "0")}`;
    const starting = dated.filter((i) => i.date.startsWith(key));
    return {
      key,
      month: index,
      total: starting.length,
      done: starting.filter((i) => i.completedAt).length,
      missed: starting.filter((i) => outcomeOf(i, today) === "missed").length,
      planned: starting.reduce((sum, i) => sum + i.budget, 0),
      spent: starting.reduce((sum, i) => sum + i.spent, 0),
    };
  });

  let planned = 0, spent = 0, outstanding = 0, toFund = 0;
  let settledSpend = 0, savings = 0, overspend = 0;
  const kinds = new Map<Kind, KindRow>();
  for (const item of plan.items) {
    const budget = cents(item.budget);
    const paid = cents(item.spent);
    const due = unpaid(item);
    planned += budget;
    spent += paid;
    outstanding += due;
    toFund += funding(item).needed;
    // A cheaper bill only saves money once there is nothing left to pay.
    if (!due) {
      settledSpend += paid;
      savings += Math.max(0, budget - paid);
    }
    overspend += Math.max(0, paid - budget);

    const row = kinds.get(item.kind) ?? { kind: item.kind, total: 0, done: 0, planned: 0, spent: 0 };
    row.total += 1;
    if (item.completedAt) row.done += 1;
    row.planned += item.budget;
    row.spent += item.spent;
    kinds.set(item.kind, row);
  }

  return {
    total: dated.length,
    ...counts,
    someday: plan.items.length - dated.length,
    onTime,
    late,
    // Money is counted across everything, undated included: a cost you have
    // already carried is real whether or not you ever fixed a day for it.
    planned: planned / 100,
    spent: spent / 100,
    outstanding: outstanding / 100,
    toFund: toFund / 100,
    settledSpend: settledSpend / 100,
    savings: savings / 100,
    overspend: overspend / 100,
    upcoming: today.slice(0, 4) < String(plan.year),
    slips,
    months,
    kinds: [...kinds.values()].sort((a, b) => b.total - a.total),
    running: today.slice(0, 4) <= String(plan.year),
  };
}

/*
 * Module: budget
 * Purpose: work out what a budget actually says, once its lines are resolved.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Kept apart from the store because none of it needs React and all of it needs
 * testing by eye - these are the numbers somebody will plan a year around.
 */

import { unpaid } from "./payment";
import { MONTHS_LONG } from "./format";
import { newId, type Budget, type BudgetLine, type IncomeLine, type Item } from "./types";

export type ResolvedLine = BudgetLine & {
  planned: number;
  actual: number;
  item: Item | null;
};

/**
 * A line that points at an item reports that item's figures rather than its
 * own. The stored numbers stay where they are so unlinking gives them back.
 */
export function resolveLine(line: BudgetLine, items: Item[]): ResolvedLine {
  if (!line.itemId) return { ...line, item: null };
  const item = items.find((i) => i.id === line.itemId) ?? null;
  if (!item) return { ...line, item: null };
  return {
    ...line,
    label: item.title,
    planned: item.budget,
    actual: item.spent,
    done: !unpaid(item) || (item.settled === undefined && line.done),
    item,
  };
}

// A deleted plan must not take its spending history out of the budget.
export function detachItem(budget: Budget, item: Item): Budget {
  if (!budget.lines.some((l) => l.itemId === item.id)) return budget;
  return {
    ...budget,
    lines: budget.lines.map((line) =>
      line.itemId === item.id
        ? { id: line.id, label: item.title, planned: item.budget, actual: item.spent, done: resolveLine(line, [item]).done }
        : line,
    ),
    updatedAt: new Date().toISOString(),
  };
}

export type Totals = {
  expected: number;
  received: number;
  planned: number;
  actual: number;
  /** What the plan leaves over, if the money turns up. */
  headroom: number;
  /** What is actually left in hand right now. */
  inHand: number;
  settled: number;
  outstanding: number;
  overspend: number;
};

export function totals(budget: Budget, items: Item[]): Totals {
  const lines = budget.lines.map((l) => resolveLine(l, items));
  const cents = (n: number) => Math.round(n * 100);
  const expected = budget.income.reduce((s, i) => s + cents(i.expected), 0);
  const received = budget.income.reduce((s, i) => s + cents(i.received), 0);
  const planned = lines.reduce((s, l) => s + cents(l.planned), 0);
  const actual = lines.reduce((s, l) => s + cents(l.actual), 0);
  return {
    expected: expected / 100,
    received: received / 100,
    planned: planned / 100,
    actual: actual / 100,
    headroom: (expected - planned) / 100,
    inHand: (received - actual) / 100,
    settled: lines.filter((l) => l.done).length,
    outstanding: lines.filter((l) => !l.done).length,
    overspend: lines.reduce((s, l) => s + Math.max(0, cents(l.actual) - cents(l.planned)), 0) / 100,
  };
}

export function budgetLabel(budget: Budget, year: number): string {
  if (budget.name) return budget.name;
  return budget.month ? `${MONTHS_LONG[budget.month - 1]} ${year}` : `${year}`;
}

export function periodLabel(budget: Budget, year: number): string {
  return budget.month ? `${MONTHS_LONG[budget.month - 1]} ${year}` : `All of ${year}`;
}

export function newBudget(month: number | null, year: number): Budget {
  const now = new Date().toISOString();
  return {
    id: newId("b"),
    name: month ? `${MONTHS_LONG[month - 1]} ${year}` : `${year} in full`,
    month,
    income: [],
    lines: [],
    note: "",
    createdAt: now,
    updatedAt: now,
  };
}

export function newLine(label = "", planned = 0): BudgetLine {
  return { id: newId("bl"), label, planned, actual: 0, done: false };
}

export function lineFromItem(item: Item): BudgetLine {
  return { id: newId("bl"), label: item.title, planned: item.budget, actual: item.spent, done: !unpaid(item), itemId: item.id };
}

export function newIncome(label = "", expected = 0): IncomeLine {
  return { id: newId("in"), label, expected, received: 0 };
}

/** Items that fall inside a budget's period and are not already on it. */
export function offerable(budget: Pick<Budget, "lines" | "month">, items: Item[], year: number): Item[] {
  const taken = new Set(budget.lines.map((l) => l.itemId).filter(Boolean));
  return items.filter((i) => {
    if (taken.has(i.id)) return false;
    if (i.budget <= 0 && i.spent <= 0) return false;
    if (!budget.month) return true;
    const month = Number(i.date.slice(5, 7));
    return i.date.startsWith(String(year)) && month === budget.month;
  });
}

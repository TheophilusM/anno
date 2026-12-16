/*
 * Module: budget
 * Purpose: work out what a budget actually says, once its lines are resolved.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Kept apart from the store because none of it needs React and all of it needs
 * testing by eye - these are the numbers somebody will plan a year around.
 */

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
    label: line.label || item.title,
    planned: item.budget,
    actual: item.spent,
    // An item with everything ticked off has been dealt with.
    done: item.checklist.length > 0 ? item.checklist.every((c) => c.done) : line.done,
    item,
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
  const expected = budget.income.reduce((s, i) => s + i.expected, 0);
  const received = budget.income.reduce((s, i) => s + i.received, 0);
  const planned = lines.reduce((s, l) => s + l.planned, 0);
  const actual = lines.reduce((s, l) => s + l.actual, 0);
  return {
    expected,
    received,
    planned,
    actual,
    headroom: expected - planned,
    inHand: received - actual,
    settled: lines.filter((l) => l.done).length,
    outstanding: lines.filter((l) => !l.done).length,
    overspend: lines.reduce((s, l) => s + Math.max(0, l.actual - l.planned), 0),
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
  return { id: newId("bl"), label: item.title, planned: 0, actual: 0, done: false, itemId: item.id };
}

export function newIncome(label = "", expected = 0): IncomeLine {
  return { id: newId("in"), label, expected, received: 0 };
}

/** Items that fall inside a budget's period and are not already on it. */
export function offerable(budget: Budget, items: Item[], year: number): Item[] {
  const taken = new Set(budget.lines.map((l) => l.itemId).filter(Boolean));
  return items.filter((i) => {
    if (taken.has(i.id)) return false;
    if (i.budget <= 0) return false;
    if (!budget.month) return true;
    const month = Number(i.date.slice(5, 7));
    return i.date.startsWith(String(year)) && month === budget.month;
  });
}

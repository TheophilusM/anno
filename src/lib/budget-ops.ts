/*
 * Module: budget-ops
 * Purpose: the edits a budget can take, as plain list transforms.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-19
 *
 * These were hooks inside plan-store, which meant the only way to check that
 * removing a line left the rest of the budget alone was to render the whole
 * planner. They are ordinary functions here: each returns the transform that
 * mutateBudgets wants, so plan-store keeps the wiring and this keeps the
 * rules.
 *
 * Every edit that changes what a budget contains stamps the budget, because
 * a merge between two devices is only as good as those stamps. Adding a
 * budget does not stamp - it arrives with its own timestamp - and removing
 * one has nothing left to stamp.
 */

import type { Budget, BudgetLine, IncomeLine } from "./types";

export type BudgetEdit = (budgets: Budget[]) => Budget[];

const now = () => new Date().toISOString();

export const touch = (b: Budget, at = now()): Budget => ({ ...b, updatedAt: at });

/** Applies `change` to one budget and stamps it, leaving the others as they are. */
function onBudget(id: string, change: (b: Budget) => Budget, at?: string): BudgetEdit {
  return (budgets) => budgets.map((b) => (b.id === id ? touch(change(b), at) : b));
}

export function addBudget(made: Budget): BudgetEdit {
  return (budgets) => [...budgets, made];
}

export function editBudget(id: string, patch: Partial<Budget>, at?: string): BudgetEdit {
  return onBudget(id, (b) => ({ ...b, ...patch }), at);
}

export function dropBudget(id: string): BudgetEdit {
  return (budgets) => budgets.filter((b) => b.id !== id);
}

export function addLine(budgetId: string, line: BudgetLine, at?: string): BudgetEdit {
  return onBudget(budgetId, (b) => ({ ...b, lines: [...b.lines, line] }), at);
}

export function editLine(
  budgetId: string,
  lineId: string,
  patch: Partial<BudgetLine>,
  at?: string,
): BudgetEdit {
  return onBudget(
    budgetId,
    (b) => ({ ...b, lines: b.lines.map((l) => (l.id === lineId ? { ...l, ...patch } : l)) }),
    at,
  );
}

export function dropLine(budgetId: string, lineId: string, at?: string): BudgetEdit {
  return onBudget(budgetId, (b) => ({ ...b, lines: b.lines.filter((l) => l.id !== lineId) }), at);
}

export function addIncome(budgetId: string, line: IncomeLine, at?: string): BudgetEdit {
  return onBudget(budgetId, (b) => ({ ...b, income: [...b.income, line] }), at);
}

export function editIncome(
  budgetId: string,
  lineId: string,
  patch: Partial<IncomeLine>,
  at?: string,
): BudgetEdit {
  return onBudget(
    budgetId,
    (b) => ({ ...b, income: b.income.map((l) => (l.id === lineId ? { ...l, ...patch } : l)) }),
    at,
  );
}

export function dropIncome(budgetId: string, lineId: string, at?: string): BudgetEdit {
  return onBudget(budgetId, (b) => ({ ...b, income: b.income.filter((l) => l.id !== lineId) }), at);
}

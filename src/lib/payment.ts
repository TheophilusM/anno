import type { Expense, Item } from "./types";

export const cents = (amount: number) => Math.round(amount * 100);

export function unpaid(item: Item) {
  return item.settled ? 0 : Math.max(0, cents(item.budget) - cents(item.spent));
}

export function paymentDate(item: Item) {
  return item.paymentDue || item.date;
}

export function paymentLabel(item: Item) {
  if (item.settled) return "Settled";
  if (!unpaid(item)) return item.spent ? "Paid" : "No cost";
  return item.spent ? "Part paid" : "Unpaid";
}

export function funding(item: Item) {
  const saved = cents(item.setAside ?? 0);
  const left = unpaid(item);
  const covered = cents(item.spent) + saved;
  const target = cents(item.budget);
  return {
    saved,
    needed: Math.max(0, left - saved),
    surplus: Math.max(0, saved - left),
    percent: target ? Math.min(100, Math.floor(covered * 100 / target)) : 0,
  };
}

export function recordExpense(item: Item, entry: Expense, useSavings: boolean) {
  const amount = cents(entry.amount);
  const saved = cents(item.setAside ?? 0);
  const used = useSavings ? Math.min(amount, saved) : 0;
  return {
    spent: (cents(item.spent) + amount) / 100,
    setAside: (saved - used) / 100,
    expenses: [...(item.expenses ?? []), { ...entry, fromSavings: used / 100 }],
  };
}

export function reverseExpense(item: Item, entry: Expense) {
  return {
    spent: Math.max(0, cents(item.spent) - cents(entry.amount)) / 100,
    setAside: (cents(item.setAside ?? 0) + cents(entry.fromSavings ?? 0)) / 100,
    expenses: item.expenses?.filter((e) => e.id !== entry.id),
  };
}

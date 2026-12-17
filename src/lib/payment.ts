import type { Item } from "./types";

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

import type { Item } from "./types";
import { cents } from "./payment";

export type CostField = { key: string; label: string; amount: number };
export type CurrencyRequest = {
  title: string;
  from: string;
  to: string;
  year: number;
  count?: number;
  fields: CostField[];
};
export type AskAmounts = (request: CurrencyRequest) => Promise<Record<string, number> | null>;

type CostPlan = Pick<Item, "title" | "budget" | "spent" | "setAside" | "expenses" | "estimates" | "repeatDefaults">;

export async function destinationCosts<T extends CostPlan>(item: T, from: string, to: string, year: number, ask?: AskAmounts, count?: number) {
  if (from === to) return item;
  const fields: CostField[] = [];
  function field(key: string, label: string, amount?: number) {
    if (amount) fields.push({ key, label, amount });
  }
  field("budget", "Budget", item.budget);
  field("series", "Repeating budget", item.repeatDefaults?.budget);
  field("saved", "Set aside", item.setAside);
  let recorded = 0;
  item.expenses?.forEach((e, i) => {
    recorded += cents(e.amount);
    field("expense" + i, e.label || "Expense", e.amount);
    field("used" + i, "From savings for " + e.label, e.fromSavings);
  });
  field("spent", recorded ? "Other spending" : "Spent", Math.max(0, cents(item.spent) - recorded) / 100);
  item.estimates?.forEach((e, i) => field("estimate" + i, e.label + " estimate", e.amount));
  if (!fields.length) return item;

  const amounts = await ask?.({ title: item.title, from, to, year, count, fields });
  if (!amounts) return null;
  for (const { key } of fields) {
    const value = amounts[key];
    if (value == null || !Number.isFinite(value) || value < 0 || !Number.isSafeInteger(cents(value))) {
      throw new Error("Enter each amount in " + to + ".");
    }
  }
  const expenses = item.expenses?.map((e, i) => {
    const amount = amounts["expense" + i] ?? 0;
    const fromSavings = amounts["used" + i] ?? 0;
    if (fromSavings > amount) throw new Error("Savings used cannot exceed the expense.");
    return { ...e, amount, fromSavings };
  });
  const spent = (expenses ?? []).reduce((sum, e) => sum + cents(e.amount), cents(amounts.spent ?? 0));
  return {
    ...item,
    repeatDefaults: item.repeatDefaults?.budget ? { ...item.repeatDefaults, budget: amounts.series } : item.repeatDefaults,
    budget: amounts.budget ?? 0, spent: spent / 100, setAside: amounts.saved ?? 0, expenses,
    estimates: item.estimates?.map((e, i) => ({ ...e, amount: amounts["estimate" + i] ?? 0 })),
  };
}

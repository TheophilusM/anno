import { addDays, addMinutes, format, parseISO } from "date-fns";
import type { Item, YearPlan } from "./types";
import { budgetLabel } from "./budget";

type Slot = Pick<Item, "date" | "end" | "time" | "minutes">;
export type Candidate = Slot & Pick<Item, "budget" | "checklist">;

function interval(item: Slot) {
  if (item.time && !item.end) {
    const start = parseISO(item.date + "T" + item.time);
    return [start, addMinutes(start, item.minutes ?? 60)] as const;
  }
  return [parseISO(item.date), addDays(parseISO(item.end ?? item.date), 1)] as const;
}

export function overlaps(slot: Slot, items: Item[]) {
  const [start, finish] = interval(slot);
  return items.filter((i) => {
    if (!i.date) return false;
    const [a, b] = interval(i);
    return a < finish && b > start;
  });
}

export function conflicts(candidate: Candidate, original: Item | null, years: YearPlan[], today: string) {
  const { date, budget, checklist } = candidate;
  const key = date.slice(0, 7);
  const destination = years.find((p) => p.year === Number(date.slice(0, 4)));
  const others = years.flatMap((p) => p.items.filter((i) => i !== original));
  const clashes = overlaps(candidate, others);
  const late = checklist.filter((t) => !t.done && t.due && (t.due < today || t.due > date));
  const cents = (n: number) => Math.round(n * 100);
  const costs = others.reduce((sum, i) => i.date.startsWith(key) ? sum + cents(i.budget) : sum, cents(budget));
  // Monthly budgets can be alternatives. Compare each on its own, counting
  // plans once even when a budget already contains a link to one.
  const shortfalls = (destination?.budgets ?? []).flatMap((b) => {
    if (!budget || b.month !== Number(key.slice(5)) || !b.income.length) return [];
    const income = b.income.reduce((sum, i) => sum + cents(i.expected), 0);
    const bills = b.lines.reduce((sum, l) => l.itemId ? sum : sum + cents(l.planned), 0);
    const gap = costs + bills - income;
    return gap > 0 ? [{ id: b.id, name: budgetLabel(b, destination!.year), gap: gap / 100 }] : [];
  });
  return { clashes, late, shortfalls };
}

export function nextOpening(candidate: Candidate, others: Item[], limit: string, today: string) {
  const start = parseISO(candidate.date);
  for (let n = 1; n <= 31; n++) {
    const date = format(addDays(start, n), "yyyy-MM-dd");
    if (date > limit) break;
    if (date < today) continue;
    const end = candidate.end && format(addDays(parseISO(candidate.end), n), "yyyy-MM-dd");
    if (!overlaps({ ...candidate, date, end }, others).length) return date;
  }
  return null;
}

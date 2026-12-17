import { parseBackup } from "./backup";
import { skipKey } from "./repeat";
import { emptyYear, hydrate, type YearPlan } from "./types";

export function previewDeviceCopy(raw: string, current: YearPlan) {
  // A device file cannot establish ownership of an event in the signed-in account.
  const source = hydrate(parseBackup(raw, emptyYear(current.year)));
  const occupied = current.items.length || current.budgets?.length || current.currency;
  if (occupied && (current.currency ?? "USD") !== source.currency) {
    throw new Error(`This device uses ${source.currency} and Drive uses ${current.currency ?? "USD"}. Check both currencies before copying.`);
  }

  const existing = new Set(current.items.map((i) => i.id));
  // A repeat generated independently in each planner can have two different ids.
  const slots = new Map(current.items.filter((i) => i.repeat && i.repeat !== "none").map((i) => [skipKey(i), i.id]));
  const matches = new Map<string, string>();
  const items = source.items.filter((item) => {
    if (existing.has(item.id)) return false;
    if (!item.repeat || item.repeat === "none") return true;
    const slot = skipKey(item);
    const match = slots.get(slot);
    if (match) matches.set(item.id, match);
    return !match && !current.skipped?.includes(slot);
  });
  const ids = new Set([...existing, ...items.map((i) => i.id)]);
  const link = (id: string) => matches.get(id) ?? id;
  const budgets = (source.budgets ?? []).filter((b) => !current.budgets?.some((d) => d.id === b.id));
  for (const budget of budgets) {
    for (const line of budget.lines) {
      if (!line.itemId) continue;
      const id = link(line.itemId);
      if (!ids.has(id)) throw new Error(`A plan in ${budget.name} was skipped in Drive. Check the repeat before copying.`);
      line.itemId = id;
    }
  }
  const skipped = new Set(current.skipped);
  for (const key of source.skipped ?? []) if (!slots.has(key)) skipped.add(key);
  const after: YearPlan = {
    ...current,
    currency: current.currency ?? source.currency,
    skipped: [...skipped],
    items: [...current.items, ...items.map((i) => ({
      ...i, related: i.related?.map(link).filter((id) => ids.has(id)),
    }))],
    budgets: [...(current.budgets ?? []), ...budgets],
  };
  return {
    before: current, after, raw,
    added: items.length, budgets: budgets.length,
    skipped: source.items.length - items.length + (source.budgets?.length ?? 0) - budgets.length,
    skips: skipped.size - (current.skipped?.length ?? 0),
  };
}

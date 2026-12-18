/*
 * Module: advice
 * Purpose: what the year looks like once somebody actually reads it.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-18
 *
 * Anno was good at recording a year and said nothing about it. Everything
 * here is derived from what a plan already carries - its weight, its date,
 * what it costs and what has been paid - so none of it asks the person for
 * anything new. The rule throughout is to speak only when there is something
 * worth saying: a note nobody acts on trains people to ignore the next one.
 */

import type { Item, YearPlan } from "./types";
import { isSomeday } from "./year-view";
import { funding, paymentDate, unpaid } from "./payment";
import { MONTHS_LONG } from "./format";

export type Note = {
  id: string;
  tone: "warn" | "watch";
  title: string;
  detail: string;
  /** The plans this is about, so the page can link to them. */
  items: string[];
  month?: number;
};

/** A month carrying this many major plans is doing too much. */
const CROWDED = 2;
/** Two major plans closer than this are really one stretch of work. */
const COLLISION_DAYS = 7;
/** A single month holding more than this share of the year's money. */
const CONCENTRATED = 0.4;
/** How far ahead an unfunded commitment is worth raising. */
const HORIZON_DAYS = 60;
/*
 * And how big it has to be. Without this, a year holding a few streaming
 * subscriptions produces a note per subscription every month, which is the
 * fastest way to teach somebody to ignore the whole panel. A share of the
 * year rather than a fixed figure, so it travels across currencies.
 */
const MATERIAL = 0.1;

const dated = (plan: YearPlan) => plan.items.filter((i) => !isSomeday(i) && !i.completedAt);
const monthOf = (i: Item) => Number(i.date.slice(5, 7)) - 1;
const days = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

function crowded(plan: YearPlan): Note[] {
  const byMonth = new Map<number, Item[]>();
  for (const i of dated(plan).filter((i) => i.weight === "major")) {
    const m = monthOf(i);
    byMonth.set(m, [...(byMonth.get(m) ?? []), i]);
  }
  return [...byMonth.entries()]
    .filter(([, items]) => items.length >= CROWDED)
    .map(([month, items]) => ({
      id: `crowded-${month}`,
      tone: "warn" as const,
      title: `${MONTHS_LONG[month]} is carrying ${plural(items.length, "major plan", "major plans")}`,
      detail: `${items.map((i) => i.title).join(", ")}. Each of these was marked as shaping the month around it, and they are all in the same one.`,
      items: items.map((i) => i.id),
      month,
    }));
}

function collisions(plan: YearPlan): Note[] {
  const major = dated(plan)
    .filter((i) => i.weight === "major")
    .sort((a, b) => a.date.localeCompare(b.date));
  const out: Note[] = [];
  for (let n = 1; n < major.length; n++) {
    const before = major[n - 1]!;
    const after = major[n]!;
    const gap = days(before.end ?? before.date, after.date);
    if (gap < 0 || gap > COLLISION_DAYS) continue;
    out.push({
      id: `collision-${before.id}-${after.id}`,
      tone: "warn",
      title: gap === 0 ? `${before.title} and ${after.title} run into each other`
        : `${plural(gap, "day", "days")} between ${before.title} and ${after.title}`,
      detail: "Both are major. Whatever the first one overruns by comes straight out of the second.",
      items: [before.id, after.id],
      month: monthOf(after),
    });
  }
  return out;
}

function unfunded(plan: YearPlan, today: string): Note[] {
  const planned = dated(plan).reduce((sum, i) => sum + i.budget, 0);
  return dated(plan)
    .filter((i) => {
      const due = paymentDate(i);
      if (!due || unpaid(i) <= 0) return false;
      const ahead = days(today, due);
      if (ahead < 0 || ahead > HORIZON_DAYS || funding(i).saved > 0) return false;
      return i.weight === "major" || i.budget >= planned * MATERIAL;
    })
    .map((i) => ({
      id: `unfunded-${i.id}`,
      tone: "warn" as const,
      title: `${i.title} is due in ${plural(days(today, paymentDate(i)), "day", "days")} with nothing put aside`,
      detail: "Nothing has been paid or saved against it yet.",
      items: [i.id],
      month: monthOf(i),
    }));
}

function concentrated(plan: YearPlan): Note[] {
  const items = dated(plan).filter((i) => i.budget > 0);
  const total = items.reduce((sum, i) => sum + i.budget, 0);
  if (total <= 0) return [];
  const byMonth = new Map<number, number>();
  for (const i of items) byMonth.set(monthOf(i), (byMonth.get(monthOf(i)) ?? 0) + i.budget);
  return [...byMonth.entries()]
    .filter(([, sum]) => sum / total > CONCENTRATED)
    // One month holding everything is only worth saying when there are others.
    .filter(() => byMonth.size > 1)
    .map(([month, sum]) => ({
      id: `concentrated-${month}`,
      tone: "watch" as const,
      title: `${Math.round((sum / total) * 100)}% of the year's money is in ${MONTHS_LONG[month]}`,
      detail: "Worth knowing before anything else lands in that month.",
      items: items.filter((i) => monthOf(i) === month).map((i) => i.id),
      month,
    }));
}

function overspent(plan: YearPlan): Note[] {
  return plan.items
    .filter((i) => i.budget > 0 && i.spent > i.budget)
    .map((i) => ({
      id: `over-${i.id}`,
      tone: "warn" as const,
      title: `${i.title} is over its budget`,
      detail: `Planned ${i.budget}, spent ${i.spent}.`,
      items: [i.id],
      month: i.date ? monthOf(i) : undefined,
    }));
}

const ORDER = { warn: 0, watch: 1 };

/** Everything worth saying about a year, most pressing first. */
export function adviseYear(plan: YearPlan, today: string): Note[] {
  return [
    ...overspent(plan),
    ...unfunded(plan, today),
    ...collisions(plan),
    ...crowded(plan),
    ...concentrated(plan),
  ].sort((a, b) => ORDER[a.tone] - ORDER[b.tone] || (a.month ?? 12) - (b.month ?? 12));
}

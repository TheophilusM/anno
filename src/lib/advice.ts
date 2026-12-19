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
import { money, MONTHS_LONG } from "./format";

export type Note = {
  id: string;
  tone: "warn" | "watch";
  title: string;
  detail: string;
  /** The plans this is about, so the page can link to them. */
  items: string[];
  month?: number;
  /*
   * How soon, in days, and how much is exposed. Both optional, because a
   * crowded month is neither. They order the panel: a payment missed last
   * week has to sit above one due in seven weeks, whatever month it is in.
   */
  at?: number;
  amount?: number;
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
/*
 * Money outlives the activity. A trip that has happened and still owes the
 * balance is exactly the thing somebody needs telling about, so the funding
 * notes count completed plans where the scheduling notes do not.
 */
/*
 * Money in scope. An undated intention still counts when a payment date was
 * put on it: "sometime next year" with a deposit due in March is a
 * commitment, and leaving it out meant Forecast saw it and Review did not.
 */
const owing = (plan: YearPlan) => plan.items.filter((i) => !isSomeday(i) || !!i.paymentDue);
const monthOf = (i: Item) => Number(i.date.slice(5, 7)) - 1;
/*
 * Where a plan sits in THIS year. One that began before it is carried in,
 * so it belongs to January here however busy its own December was.
 */
const monthIn = (i: Item, year: number) => (Number(i.date.slice(0, 4)) < year ? 0 : monthOf(i));
/* Still running during this year, rather than only owing it a payment. */
const runsThrough = (i: Item, year: number) =>
  !!i.date && i.date <= `${year}-12-31` && (i.end ?? i.date) >= `${year}-01-01`;
const days = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

function crowded(plan: YearPlan, visiting: Item[]): Note[] {
  const byMonth = new Map<number, Item[]>();
  const here = [...dated(plan), ...visiting.filter((i) => runsThrough(i, plan.year))];
  for (const i of here.filter((i) => i.weight === "major")) {
    const m = monthIn(i, plan.year);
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

function collisions(plan: YearPlan, visiting: Item[]): Note[] {
  const major = [...dated(plan), ...visiting.filter((i) => runsThrough(i, plan.year))]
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
  const planned = owing(plan).reduce((sum, i) => sum + i.budget, 0);
  const cash = plan.currency;
  return owing(plan)
    .filter((i) => {
      const due = paymentDate(i);
      if (!due || unpaid(i) <= 0) return false;
      /*
       * What is left after everything paid and set aside, not whether a
       * single dollar was saved. Checking saved > 0 meant putting one dollar
       * away against a thousand silenced the warning entirely.
       */
      if (funding(i).needed <= 0) return false;
      // Overdue is the most worth saying of all, so it is not a horizon miss.
      if (days(today, due) > HORIZON_DAYS) return false;
      return i.weight === "major" || i.budget >= planned * MATERIAL;
    })
    .map((i) => {
      const ahead = days(today, paymentDate(i));
      const { saved, needed } = funding(i);
      const paid = i.spent ?? 0;
      const put = [
        paid > 0 ? `paid ${money(paid, false, cash)}` : "",
        saved > 0 ? `set aside ${money(saved / 100, false, cash)}` : "",
      ].filter(Boolean);
      return {
        id: `unfunded-${i.id}`,
        tone: "warn" as const,
        title: ahead < 0
          ? `${i.title} was due ${plural(-ahead, "day", "days")} ago and still needs ${money(needed / 100, false, cash)}`
          : `${i.title} is due in ${plural(ahead, "day", "days")} and still needs ${money(needed / 100, false, cash)}`,
        detail: put.length
          ? `You have ${put.join(" and ")} of ${money(i.budget, false, cash)}.`
          : `Nothing has been paid or set aside against ${money(i.budget, false, cash)} yet.`,
        items: [i.id],
        // The deadline the note is about, not the activity - a trip in March
        // paid for in January belongs to January here.
        month: monthIn({ ...i, date: paymentDate(i) }, plan.year),
        at: ahead,
        amount: needed / 100,
      };
    });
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
export function adviseYear(plan: YearPlan, today: string, visiting: Item[] = []): Note[] {
  /*
   * Plans from the years either side that run through this one. A December
   * trip and a January project three days apart are a collision whatever
   * file they live in, and the year grid already counts them in both.
   * Their money stays in their own year, so only the scheduling notes see
   * them.
   */
  const near = visiting.filter((i) => !isSomeday(i) && !i.completedAt);
  return [
    ...overspent(plan),
    ...unfunded(plan, today),
    ...collisions(plan, near),
    ...crowded(plan, near),
    ...concentrated(plan),
  ].sort((a, b) =>
    ORDER[a.tone] - ORDER[b.tone]
    || (a.at ?? Infinity) - (b.at ?? Infinity)
    || (b.amount ?? 0) - (a.amount ?? 0)
    || (a.month ?? 12) - (b.month ?? 12));
}

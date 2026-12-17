/*
 * Module: merge
 * Purpose: reconcile two copies of a year that were both edited, so a save
 *          that lost the race can be replayed rather than refused.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-18
 *
 * Anno has no server to order writes, so two copies of the same year - a tab
 * and the installed app, most often - can both be ahead of each other. The
 * guard that catches this is right to catch it. Refusing was the wrong answer
 * to it: the two copies almost always disagree about different plans, which
 * is a merge, not a conflict.
 *
 * Items carry updatedAt, and a deletion leaves a tombstone, so for any plan
 * each side can say when it last had an opinion. The later opinion wins, and
 * a deletion is an opinion like any other - without tombstones a union
 * resurrects whatever the other copy threw away, which is worse than the
 * banner this replaces.
 *
 * What is deliberately NOT merged: budgets, skipped months and the currency.
 * Those have no per-record stamp here, so picking a winner would be a guess,
 * and a wrong guess loses a month's budget silently. When they differ the
 * merge declines and the caller falls back to asking. Quietly corrupting a
 * year is worse than a banner, which is the whole reason the banner exists.
 */

import type { Item, Removal, YearPlan } from "./types";

/** Everything about an item except when it was touched. */
function same(a: Item, b: Item): boolean {
  const strip = ({ updatedAt: _drop, ...rest }: Item) => rest;
  return JSON.stringify(strip(a)) === JSON.stringify(strip(b));
}

/**
 * Mark what this edit did, so a later merge can tell who moved last. New and
 * changed plans take the moment; untouched ones keep the stamp they had, or
 * every save would look like it rewrote the year.
 */
export function stamp(before: YearPlan, next: YearPlan, now: string): YearPlan {
  const was = new Map(before.items.map((i) => [i.id, i]));
  const items = next.items.map((item) => {
    const old = was.get(item.id);
    return old && same(old, item) ? { ...item, updatedAt: old.updatedAt } : { ...item, updatedAt: now };
  });

  const here = new Set(items.map((i) => i.id));
  // A plan that came back is no longer deleted, so its tombstone goes.
  const kept = (next.removed ?? before.removed ?? []).filter((r) => !here.has(r.id));
  const gone: Removal[] = before.items
    .filter((i) => !here.has(i.id) && !kept.some((r) => r.id === i.id))
    .map((i) => ({ id: i.id, at: now }));

  return { ...next, items, removed: [...kept, ...gone] };
}

function when(removed: Removal[] | undefined, id: string): string | null {
  return removed?.find((r) => r.id === id)?.at ?? null;
}

/*
 * The side that spoke last about this plan wins. A missing stamp counts as
 * the beginning of time, so anything stamped beats anything not, and a tie
 * goes to the copy already on Drive rather than to the one trying to
 * overwrite it.
 */
function pick(mine: Item | undefined, mineGone: string | null, theirs: Item | undefined, theirsGone: string | null) {
  const a = mine?.updatedAt ?? mineGone ?? "";
  const b = theirs?.updatedAt ?? theirsGone ?? "";
  if (a > b) return mineGone && mineGone >= (mine?.updatedAt ?? "") ? null : mine ?? null;
  return theirsGone && theirsGone >= (theirs?.updatedAt ?? "") ? null : theirs ?? null;
}

/** The two years as one, or null when that cannot be decided safely. */
export function mergePlans(mine: YearPlan, latest: YearPlan): YearPlan | null {
  if (mine.year !== latest.year) return null;
  const settled = (p: YearPlan) => JSON.stringify([p.budgets ?? [], p.skipped ?? [], p.currency ?? "USD"]);
  if (settled(mine) !== settled(latest)) return null;

  const ids = [...new Set([...mine.items.map((i) => i.id), ...latest.items.map((i) => i.id)])];
  const byId = (p: YearPlan) => new Map(p.items.map((i) => [i.id, i]));
  const a = byId(mine);
  const b = byId(latest);

  const items: Item[] = [];
  for (const id of ids) {
    const chosen = pick(a.get(id), when(mine.removed, id), b.get(id), when(latest.removed, id));
    if (chosen) items.push(chosen);
  }

  const removed = [...(latest.removed ?? [])];
  for (const r of mine.removed ?? []) {
    if (!removed.some((x) => x.id === r.id)) removed.push(r);
  }

  return {
    ...latest,
    items: items.sort((x, y) => x.date.localeCompare(y.date)),
    removed: removed.filter((r) => !items.some((i) => i.id === r.id)),
    updatedAt: mine.updatedAt > latest.updatedAt ? mine.updatedAt : latest.updatedAt,
  };
}

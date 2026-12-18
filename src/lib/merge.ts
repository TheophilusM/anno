/*
 * Module: merge
 * Purpose: reconcile two copies of a year that were both edited, so a save
 *          that lost the race can be replayed rather than refused.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-18
 */

import { cents } from "./payment";
import type { Expense, Item, Removal, YearPlan } from "./types";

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

export type Conflict = { title: string; field: string; local: unknown; drive: unknown };
export type ResolveConflict = (conflict: Conflict) => Promise<"local" | "drive" | null>;

function equal(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// Compare the amounts outside the ledger. Two independent payments may
// have the same amount, and only the entry ids tell us to count both.
function balances(item: Item) {
  let other = cents(item.spent ?? 0);
  let pool = cents(item.setAside ?? 0);
  for (const e of item.expenses ?? []) {
    other -= cents(e.amount);
    pool += cents(e.fromSavings ?? 0);
  }
  return { other: other / 100, pool: pool / 100 };
}

export async function mergePlans(base: YearPlan, mine: YearPlan, latest: YearPlan, resolve?: ResolveConflict): Promise<YearPlan | null> {
  if (base.year !== mine.year || mine.year !== latest.year) return null;
  const settings = (p: YearPlan) => [p.budgets ?? [], p.skipped ?? [], p.currency ?? "USD"];
  if (!equal(settings(mine), settings(latest))) return null;

  let cancelled = false;
  async function choose<T>(title: string, field: string, before: T, local: T, drive: T): Promise<T> {
    if (equal(local, drive) || equal(before, drive)) return local;
    if (equal(before, local)) return drive;
    const side = !cancelled && await resolve?.({ title, field, local, drive });
    if (!side) cancelled = true;
    return side === "local" ? local : drive;
  }

  async function entries<T extends { id: string }>(title: string, field: string, before: T[], local: T[], drive: T[]) {
    const index = (rows: T[]) => new Map(rows.map(row => [row.id, row]));
    const a = index(before), b = index(local), c = index(drive);
    if (a.size !== before.length || b.size !== local.length || c.size !== drive.length) cancelled = true;
    const result: T[] = [];
    for (const id of new Set([...b.keys(), ...c.keys()])) {
      const old = a.get(id), left = b.get(id), right = c.get(id);
      if (field === "Task" && old && left && right) {
        const row = { ...right };
        for (const key of Object.keys({ ...old, ...left, ...right }) as (keyof T)[]) {
          row[key] = await choose(title, "Task " + String(key), old[key], left[key], right[key]);
        }
        result.push(row);
        continue;
      }
      const row = await choose(title, field, old, left, right);
      if (row) result.push(row);
    }
    return result;
  }

  const index = (p: YearPlan) => new Map(p.items.map(item => [item.id, item]));
  const original = index(base), local = index(mine), remote = index(latest);
  const items: Item[] = [];
  const removed = new Map<string, Removal>();
  for (const r of [...(mine.removed ?? []), ...(latest.removed ?? [])]) {
    if (r.at > (removed.get(r.id)?.at ?? "")) removed.set(r.id, r);
  }

  for (const id of new Set([...local.keys(), ...remote.keys()])) {
    const before = original.get(id), a = local.get(id), b = remote.get(id);
    let item: Item | undefined;
    if (!before || !a || !b) {
      // A deletion against an unchanged plan is safe. A deletion against
      // an edited plan needs an explicit choice, regardless of device clocks.
      item = await choose((before ?? a ?? b)!.title, "Plan", before, a, b);
    } else if (same(a, b) || same(before, a)) {
      item = b;
    } else if (same(before, b)) {
      item = a;
    } else {
      const title = before.title;
      const checklist = await entries(title, "Task", before.checklist, a.checklist, b.checklist);
      const expenses = await entries<Expense>(title, "Expense", before.expenses ?? [], a.expenses ?? [], b.expenses ?? []);
      const [start, left, right] = [before, a, b].map(balances);
      const other = await choose(title, "Other spending", start.other, left.other, right.other);
      const pool = await choose(title, "Savings before expenses", start.pool, left.pool, right.pool);
      const spent = expenses.reduce((sum, e) => sum + cents(e.amount), cents(other));
      const saved = expenses.reduce((sum, e) => sum - cents(e.fromSavings ?? 0), cents(pool));
      if (other < 0 || saved < 0) return null;

      const fields = ({ updatedAt: _stamp, checklist: _tasks, expenses: _entries, spent: _spent, setAside: _saved,
        date: _date, end: _end, time: _time, minutes: _minutes, ...rest }: Item) => rest;
      const schedule = ({ date, end, time, minutes }: Item) => ({ date, end, time, minutes });
      const dates = await choose(title, "Dates and time", schedule(before), schedule(a), schedule(b));
      const keys = Object.keys({ ...fields(before), ...fields(a), ...fields(b) }) as (keyof Item)[];
      const changes = [];
      for (const key of keys) {
        changes.push([key, await choose(title, key, before[key], a[key], b[key])]);
      }
      item = { ...b, ...Object.fromEntries(changes), ...dates, checklist, expenses, spent: spent / 100,
        setAside: saved / 100, updatedAt: new Date().toISOString() };
    }
    if (cancelled) return null;
    if (item) {
      items.push(item);
      removed.delete(id);
    }
  }
  return { ...latest, items: items.sort((a, b) => a.date.localeCompare(b.date)),
    removed: [...removed.values()], updatedAt: mine.updatedAt > latest.updatedAt ? mine.updatedAt : latest.updatedAt };
}

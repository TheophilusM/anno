/*
 * Module: year-view
 * Purpose: the months occupied by each plan, upcoming dates and open preparations.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

import type { Item } from "./types";

export function monthsOf(year: number, plans: Item[]) {
  const items = [...plans].sort((a, b) => a.date.localeCompare(b.date));
  return Array.from({ length: 12 }, (_, index) => {
    const key = `${year}-${String(index + 1).padStart(2, "0")}`;
    const active = items.filter((i) => i.date.slice(0, 7) <= key && (i.end ?? i.date).slice(0, 7) >= key);
    // A trip can occupy two months. Its cost only belongs to the first.
    const starts = active.filter((i) => i.date.startsWith(key));
    return {
      key,
      active,
      continuing: active.length - starts.length,
      budget: starts.reduce((sum, i) => sum + i.budget, 0),
    };
  });
}

export function upcoming(plans: Item[], today: string) {
  return plans
    .filter((i) => !i.completedAt && (i.end ?? i.date) >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""));
}

export function nextTasks(plans: Item[]) {
  return plans.filter((i) => !i.completedAt).flatMap((item) =>
    item.checklist.filter((c) => !c.done).map((task) => ({ item, task, due: task.due || item.date })),
  ).sort((a, b) => a.due.localeCompare(b.due));
}

import type { YearPlan } from "./types";

export type Change = {
  before: YearPlan;
  after: YearPlan;
  label: string;
  group?: string;
  time?: number;
  move?: { original: YearPlan; version: string | null };
};

export function rememberChange(history: Change[], change: Change, time = Date.now()) {
  const last = history.at(-1);
  if (!last || last.after !== change.before || last.move) return [{ ...change, time }];
  // A budget field commits on every keystroke.
  if (change.group && change.group === last.group && time - (last.time ?? 0) < 1500) {
    return [...history.slice(0, -1), { ...change, before: last.before, time }];
  }
  return [...history.slice(-9), { ...change, time }];
}

export function restoreChange(change: Change, current: YearPlan) {
  if (change.after !== current) return null;
  const { before } = change;
  const kept = new Map(current.items.map((item) => [item.id, item]));
  return {
    ...before,
    updatedAt: new Date().toISOString(),
    items: before.items.map((item) => {
      // Undoing an older edit after a deletion must not revive a Calendar link.
      const live = kept.get(item.id);
      if (item.calendarEventId === live?.calendarEventId && item.sharedEventId === live?.sharedEventId) return item;
      return { ...item, calendarEventId: live?.calendarEventId, sharedEventId: live?.sharedEventId };
    }),
  };
}

export function remainingChanges(history: Change[], restored: YearPlan) {
  const rest = history.slice(0, -1);
  const last = rest.at(-1);
  if (last) rest[rest.length - 1] = { ...last, after: restored };
  return rest;
}

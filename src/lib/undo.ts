import type { YearPlan } from "./types";

export type Removal = { before: YearPlan; after: YearPlan; label: string };

export function restoreRemoval(removal: Removal, current: YearPlan) {
  // Restoring a snapshot after another edit would silently undo that edit too.
  if (removal.after !== current) return null;
  const { before } = removal;
  const kept = new Set(current.items.map((item) => item.id));
  return {
    ...before,
    updatedAt: new Date().toISOString(),
    items: before.items.map((item) => {
      if (kept.has(item.id)) return item;
      // Undo is local to the planner. Publishing again is the owner's choice.
      return { ...item, calendarEventId: undefined, sharedEventId: undefined };
    }),
  };
}

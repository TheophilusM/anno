/*
 * Module: checklist-ops
 * Purpose: the edits a plan's checklist can take, as plain list transforms.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-19
 *
 * Same move as budget-ops, and for the same reason: these were five hooks
 * inside plan-store repeating the same shape, so the rule that a checklist
 * edit stamps its plan was written out five times and could only be checked
 * by rendering the planner.
 *
 * The stamp matters more here than it looks. A merge between two devices
 * reads updatedAt to decide which copy of a plan won, so a ticked task that
 * did not stamp its plan would lose to a stale copy.
 */

import { newId, type Item } from "./types";

export type ItemEdit = (items: Item[]) => Item[];

const now = () => new Date().toISOString();

/** Applies `change` to one plan's checklist and stamps that plan. */
function onChecklist(
  itemId: string,
  change: (checklist: Item["checklist"]) => Item["checklist"],
  at?: string,
): ItemEdit {
  return (items) =>
    items.map((i) =>
      i.id !== itemId ? i : { ...i, updatedAt: at ?? now(), checklist: change(i.checklist) },
    );
}

export function addTask(itemId: string, text: string, at?: string): ItemEdit {
  return onChecklist(itemId, (list) => [...list, { id: newId("c"), text, done: false }], at);
}

export function renameTask(itemId: string, entryId: string, text: string, at?: string): ItemEdit {
  return onChecklist(itemId, (list) => list.map((c) => (c.id === entryId ? { ...c, text } : c)), at);
}

export function setTaskDue(
  itemId: string,
  entryId: string,
  due: string | null,
  at?: string,
): ItemEdit {
  return onChecklist(itemId, (list) => list.map((c) => (c.id === entryId ? { ...c, due } : c)), at);
}

export function toggleTask(itemId: string, entryId: string, at?: string): ItemEdit {
  return onChecklist(
    itemId,
    (list) => list.map((c) => (c.id === entryId ? { ...c, done: !c.done } : c)),
    at,
  );
}

export function dropTask(itemId: string, entryId: string, at?: string): ItemEdit {
  return onChecklist(itemId, (list) => list.filter((c) => c.id !== entryId), at);
}

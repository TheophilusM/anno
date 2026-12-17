/*
 * Module: backup
 * Purpose: check a whole year before it can replace the open file.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-17
 */

import { CURRENCIES } from "./format";
import { parseImport, record, timestamp, validId, validSkips } from "./item-json";
import type { Budget, BudgetLine, IncomeLine, Item, YearPlan } from "./types";

function rows(value: unknown, label: string) {
  if (!Array.isArray(value)) throw new Error(`Missing list of ${label}.`);
  const ids = new Set<string>();
  return value.map((row) => {
    if (!record(row) || !validId(row.id) || ids.has(row.id)) {
      throw new Error(`Missing or duplicate id in ${label}.`);
    }
    ids.add(row.id);
    return { ...row, id: row.id } as Record<string, unknown> & { id: string };
  });
}

function amount(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function parseBackup(text: string, current: YearPlan): YearPlan {
  const data: unknown = JSON.parse(text);
  if (!record(data) || data.schemaVersion !== 1 || !Number.isInteger(data.year) || !timestamp(data.updatedAt)) {
    throw new Error("Choose a full year exported from Settings.");
  }
  if (data.year !== current.year) throw new Error(`Open ${data.year} before restoring this backup.`);
  const currency = data.currency ?? "USD";
  if (typeof currency !== "string" || !Object.hasOwn(CURRENCIES, currency)) throw new Error("Unknown currency.");
  const skipped = data.skipped ?? [];
  if (!validSkips(skipped)) throw new Error("Check the skipped occurrences in this backup.");

  const raw = rows(data.items, "plans");
  const parsed = raw.length ? parseImport(JSON.stringify(raw), current.year) : { ok: true as const, items: [] };
  if (!parsed.ok) {
    const first = parsed.problems[0]!;
    throw new Error(`Check ${first.path}. ${first.message}`);
  }
  // Only links already in the open file belong to this Google account.
  const existing = new Map(current.items.map((i) => [i.id, i]));
  const items = parsed.items.map((item, index): Item => {
    const source = raw[index]!;
    const { id, createdAt, updatedAt, movedFrom, shareHides } = source;
    if (!timestamp(createdAt) || !timestamp(updatedAt) ||
        (movedFrom != null && (!timestamp(movedFrom) || movedFrom.length !== 10))) {
      throw new Error(`Check the dates on ${item.title}.`);
    }
    if (shareHides !== undefined && (!Array.isArray(shareHides) || shareHides.some((h) => h !== "money" && h !== "note"))) {
      throw new Error(`Check sharing preferences on ${item.title}.`);
    }
    const prior = existing.get(id);
    if (!item.date && (prior?.sharedEventId || prior?.calendarEventId)) {
      throw new Error(`${item.title} is on a calendar and needs a date.`);
    }
    return {
      ...item, id, createdAt, updatedAt, movedFrom: movedFrom ?? undefined,
      shareHides: prior?.shareHides ?? shareHides,
      calendarEventId: prior?.calendarEventId, sharedEventId: prior?.sharedEventId,
      sourceEventId: prior?.sourceEventId, sourceCalendarId: prior?.sourceCalendarId,
    };
  });
  const ids = new Set(items.map((i) => i.id));
  if (current.items.some((i) => (i.sharedEventId || i.calendarEventId) && !ids.has(i.id))) {
    throw new Error("This would leave published plans behind on Google Calendar. Restore to a separate device planner instead.");
  }
  const budgets = rows(data.budgets === undefined ? [] : data.budgets, "budgets").map((b): Budget => {
    const { id, month, name, note, createdAt, updatedAt } = b;
    if (!(month === null || (typeof month === "number" && Number.isInteger(month) && month >= 1 && month <= 12))
        || typeof name !== "string" || typeof note !== "string" || !timestamp(createdAt) || !timestamp(updatedAt)) {
      throw new Error("Check the budget names and dates in this backup.");
    }
    const income = rows(b.income, "income").map(({ id, label, expected, received }): IncomeLine => {
      if (typeof label !== "string" || !amount(expected) || !amount(received)) throw new Error(`Check income in ${name}.`);
      return { id, label, expected, received };
    });
    const linked = new Set<string>();
    const lines = rows(b.lines, "budget lines").map(({ id, label, planned, actual, done, itemId }): BudgetLine => {
      if (typeof label !== "string" || !amount(planned) || !amount(actual) || typeof done !== "boolean" ||
          (itemId !== undefined && (!validId(itemId) || !ids.has(itemId) || linked.has(itemId)))) {
        throw new Error(`Check expense lines and linked plans in ${name}.`);
      }
      if (itemId) linked.add(itemId);
      return { id, label, planned, actual, done, itemId };
    });
    return { id, name, month, note, createdAt, updatedAt, income, lines };
  });
  return { schemaVersion: 1, year: data.year, currency, skipped, items, budgets, updatedAt: data.updatedAt };
}

/*
 * Module: item-json
 * Purpose: take an item out as JSON, and let one back in.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * The export is deliberately not the stored shape. Timestamps and the calendar
 * event id are the app's bookkeeping, not the user's content, so they are left
 * out - otherwise a round trip through a chat window invites someone to edit
 * fields that only mean something in here.
 *
 * Import is forgiving about shape and strict about values. One item, an array
 * of items, or a whole year file all work, because those are the three things a
 * person will plausibly paste. A bad kind or a date that is not a date is
 * refused by field and line rather than with "invalid JSON".
 */

import {
  CATEGORIES,
  KIND_CATEGORY,
  KINDS,
  WEIGHTS,
  newId,
  type Category,
  type Weight,
  type ChecklistEntry,
  type Item,
  type Kind,
  type LinkEntry,
  type YearPlan,
} from "./types";
import { isCurrency } from "./format";
import { destinationCosts, type AskAmounts } from "./currency";
import { REMINDERS } from "./reminders";
import { skipKey, updateOccurrence } from "./repeat";

export type ItemExport = Omit<Item,
  "id" | "createdAt" | "updatedAt" | "calendarEventId" | "sharedEventId" | "sourceCalendarId" | "sourceEventId"
> & { id?: string };

const SOURCES: LinkEntry["source"][] = ["Gmail", "Drive", "Link"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function validId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]+$/.test(value);
}

export function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function timestamp(value: unknown): value is string {
  return typeof value === "string" && validDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
}

export function validSkips(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((key) =>
    typeof key === "string" && /^[a-zA-Z0-9_-]+\|\d{4}(-(0[1-9]|1[0-2]))?$/.test(key),
  );
}

export function toExport(item: Item): ItemExport {
  return {
    id: item.id,
    kind: item.kind,
    title: item.title,
    date: item.date,
    end: item.end,
    where: item.where,
    time: item.time ?? null,
    minutes: item.minutes ?? null,
    repeat: item.repeat ?? "none",
    seriesId: item.seriesId,
    seriesChangedAt: item.seriesChangedAt,
    repeatAnchor: item.repeatAnchor,
    repeatUntil: item.repeatUntil,
    repeatSkipped: item.repeatSkipped,
    repeatDefaults: item.repeatDefaults,
    category: item.category,
    weight: item.weight,
    budget: item.budget,
    spent: item.spent,
    setAside: item.setAside,
    settled: item.settled,
    paymentDue: item.paymentDue,
    people: item.people,
    note: item.note,
    checklist: item.checklist,
    links: item.links,
    expenses: item.expenses,
    estimates: item.estimates,
    completedAt: item.completedAt,
    related: item.related,
    remind: item.remind,
  };
}

export function exportText(items: Item[], currency = "USD", sources?: ReadonlyMap<Item, { currency: string }>): string {
  const rows = items.map(item => ({ ...toExport(item), currency: sources?.get(item)?.currency ?? currency }));
  const payload = rows.length === 1 ? rows[0] : rows;
  return JSON.stringify(payload, null, 2);
}

/** The shape, written out for a person or a model to fill in. */
export function schemaText(year: number, currency = "USD"): string {
  return JSON.stringify(
    {
      id: "Keep the id to update a plan. Leave it out to create one.",
      kind: Object.keys(KINDS).join(" | "),
      title: "string",
      date: `${year}-03-14 or an empty string for Someday`,
      end: `null, or ${year}-03-21 for something that runs over a window`,
      where: "string or null",
      time: "HH:MM or null, only for an appointment",
      minutes: "number or null, how long it runs",
      repeat: "none | yearly | monthly",
      category: Object.keys(CATEGORIES).join(" | "),
      weight: Object.keys(WEIGHTS).join(" | "),
      currency,
      budget: 0,
      spent: 0,
      people: ["string"],
      note: "string. What you have decided and why.",
      checklist: [{ text: "string", done: false, due: "yyyy-mm-dd or null" }],
      setAside: 0,
      settled: false,
      paymentDue: "yyyy-mm-dd or null to use the plan date",
      expenses: [{ label: "string", amount: 0 }],
      completedAt: "ISO timestamp or null",
      links: [{ title: "string", source: "Gmail | Drive | Link", url: "optional" }],
      remind: REMINDERS.join(" | "),
    },
    null,
    2,
  );
}

export type Problem = { path: string; message: string };

export type ParsedItems = {
  ok: true;
  items: ItemExport[];
  sources: { currency?: string; fields: string[] }[];
};

export type ParseResult =
  | ParsedItems
  | { ok: false; problems: Problem[] };

function asArray(raw: unknown): { list: unknown[] } | Problem {
  if (Array.isArray(raw)) return { list: raw };
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    // A whole year file, as the export button on the storage page produces.
    if (Array.isArray(obj.items)) return { list: obj.items };
    return { list: [raw] };
  }
  return { path: "", message: "Expected an object or an array of objects." };
}

function checkOne(raw: unknown, at: string, year?: number, match?: Item): { item: ItemExport } | Problem[] {
  const problems: Problem[] = [];
  if (!record(raw)) {
    return [{ path: at, message: "Expected an object." }];
  }
  // Missing fields on an update mean "keep". Empty lists explicitly clear a field.
  const o: Record<string, unknown> = match ? { ...toExport(match), ...raw } : raw;
  const p = (f: string) => (at ? `${at}.${f}` : f);

  for (const key of ["id", "seriesId"]) {
    if (o[key] !== undefined && !validId(o[key])) {
      problems.push({ path: p(key), message: "Use letters, numbers, underscores or hyphens." });
    }
  }
  const kind = o.kind;
  if (typeof kind !== "string" || !Object.hasOwn(KINDS, kind)) {
    problems.push({
      path: p("kind"),
      message: `Must be one of ${Object.keys(KINDS).join(", ")}.`,
    });
  }

  const title = o.title;
  if (typeof title !== "string" || !title.trim()) {
    problems.push({ path: p("title"), message: "Required, and cannot be blank." });
  }

  const date = o.date;
  if (date === "") {
    if (o.end != null || (o.repeat && o.repeat !== "none") || o.seriesId) {
      problems.push({ path: p("date"), message: "A date is required for a range or a repeat." });
    }
    if (match?.sharedEventId || match?.calendarEventId) {
      problems.push({ path: p("date"), message: "A calendar plan needs a date." });
    }
  } else if (!validDate(date)) {
    problems.push({ path: p("date"), message: "Required, as yyyy-mm-dd." });
  } else if (year && Number(date.slice(0, 4)) !== year) {
    problems.push({ path: p("date"), message: `Open ${date.slice(0, 4)} to import this plan.` });
  } else if (match?.repeat === "monthly" && match.date.slice(0, 7) !== date.slice(0, 7)) {
    problems.push({ path: p("date"), message: "A monthly occurrence must stay in its month." });
  }

  const end = o.end ?? null;
  if (end !== null) {
    if (!validDate(end)) {
      problems.push({ path: p("end"), message: "Must be null or a yyyy-mm-dd date." });
    } else if (typeof date === "string" && end < date) {
      problems.push({ path: p("end"), message: "Cannot be before the start date." });
    }
  }

  if (o.time != null && (typeof o.time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(o.time))) {
    problems.push({ path: p("time"), message: "Use a 24-hour time such as 14:30." });
  }
  if (o.minutes != null && (typeof o.minutes !== "number" || !Number.isSafeInteger(o.minutes) || o.minutes < 1)) {
    problems.push({ path: p("minutes"), message: "Use a positive whole number of minutes." });
  }
  if (o.repeat !== undefined && (typeof o.repeat !== "string" || !["none", "monthly", "yearly"].includes(o.repeat))) {
    problems.push({ path: p("repeat"), message: "Use none, monthly or yearly." });
  }
  if (match && (match.repeat ?? "none") !== "none" && match.repeat !== o.repeat) {
    problems.push({ path: p("repeat"), message: "Edit this plan in Anno to change the series." });
  }
  for (const key of ["repeatUntil", "repeatAnchor"]) {
    if (o[key] != null && !validDate(o[key])) problems.push({ path: p(key), message: "Expected yyyy-mm-dd." });
  }
  if (o.settled !== undefined && typeof o.settled !== "boolean") {
    problems.push({ path: p("settled"), message: "Use true or false for settlement." });
  }
  if (o.paymentDue != null && !validDate(o.paymentDue)) {
    problems.push({ path: p("paymentDue"), message: "Enter a real payment date as yyyy-mm-dd." });
  }
  for (const key of ["seriesChangedAt", "completedAt"]) {
    if (o[key] != null && !timestamp(o[key])) problems.push({ path: p(key), message: "Expected an ISO date or timestamp." });
  }
  if (o.repeatSkipped !== undefined && !validSkips(o.repeatSkipped)) {
    problems.push({ path: p("repeatSkipped"), message: "Check the skipped dates." });
  }
  if (o.related !== undefined && (!Array.isArray(o.related) || !o.related.every(validId))) {
    problems.push({ path: p("related"), message: "Expected a list of linked plan ids." });
  }
  for (const key of ["note", "where", "remind"]) {
    if (o[key] != null && typeof o[key] !== "string") problems.push({ path: p(key), message: "Expected text." });
  }
  const category = o.category;
  if (category !== undefined && (typeof category !== "string" || !Object.hasOwn(CATEGORIES, category))) {
    problems.push({
      path: p("category"),
      message: `Must be one of ${Object.keys(CATEGORIES).join(", ")}.`,
    });
  }

  const weight = o.weight;
  if (weight !== undefined && (typeof weight !== "string" || !Object.hasOwn(WEIGHTS, weight))) {
    problems.push({
      path: p("weight"),
      message: `Must be one of ${Object.keys(WEIGHTS).join(", ")}.`,
    });
  }

  for (const f of ["budget", "spent", "setAside"] as const) {
    const v = o[f];
    if (v !== undefined && (typeof v !== "number" || !Number.isFinite(v) || v < 0)) {
      problems.push({ path: p(f), message: "Must be a number of zero or more." });
    }
  }

  const people = o.people;
  if (people !== undefined && (!Array.isArray(people) || people.some((x) => typeof x !== "string"))) {
    problems.push({ path: p("people"), message: "Must be an array of names." });
  }

  const checklist: ChecklistEntry[] = [];
  const links: LinkEntry[] = [];
  const expenses: Item["expenses"] = [];
  const estimates: Item["estimates"] = [];
  for (const field of ["checklist", "links", "expenses", "estimates"] as const) {
    const list = o[field];
    if (list === undefined) continue;
    if (!Array.isArray(list)) {
      problems.push({ path: p(field), message: "Expected a list." });
      continue;
    }
    const ids = new Set<string>();
    list.forEach((entry, index) => {
      const path = p(`${field}[${index}]`);
      if (!record(entry) || (entry.id !== undefined && !validId(entry.id))) {
        problems.push({ path, message: "Check the entry and its id." });
        return;
      }
      const key = field === "checklist" ? "text" : field === "links" ? "title" : "label";
      const label = entry[key];
      if (typeof label !== "string" || !label.trim()) {
        problems.push({ path: path + "." + key, message: "Add a name." });
        return;
      }
      const previous = match?.[field]?.find((row) =>
        entry.id ? row.id === entry.id : (row as Record<string, unknown>)[key] === label,
      );
      const id = entry.id ?? previous?.id ?? newId(field[0]);
      if (ids.has(id)) problems.push({ path, message: "Duplicate id." });
      ids.add(id);
      const value: Record<string, unknown> = { ...previous, ...entry };
      if (field === "checklist") {
        if (value.done !== undefined && typeof value.done !== "boolean") {
          problems.push({ path, message: "Use true or false for done." });
        } else if (value.due != null && !validDate(value.due)) {
          problems.push({ path, message: "Enter a real due date as yyyy-mm-dd." });
        } else {
          checklist.push({ id, text: label.trim(), done: value.done ?? false, due: value.due ?? null });
        }
      } else if (field === "links") {
        if (value.source !== undefined && !SOURCES.includes(value.source as LinkEntry["source"])) {
          problems.push({ path, message: "Use Gmail, Drive or Link." });
        } else if (value.url != null && (typeof value.url !== "string" || !/^https?:\/\//i.test(value.url) || !URL.canParse(value.url))) {
          problems.push({ path, message: "Enter an http or https link." });
        } else {
          links.push({ id, title: label.trim(), source: (value.source as LinkEntry["source"]) ?? "Link", url: value.url ?? undefined });
        }
      } else if (typeof value.amount !== "number" || !Number.isFinite(value.amount) || value.amount < 0) {
        problems.push({ path, message: "Enter an amount of zero or more." });
      } else {
        const entry = { id, label: label.trim(), amount: value.amount };
        if (field === "estimates") estimates.push(entry);
        else if (value.fromSavings === undefined) expenses.push(entry);
        else if (typeof value.fromSavings !== "number" || !Number.isFinite(value.fromSavings) ||
                 value.fromSavings < 0 || value.fromSavings > value.amount) {
          problems.push({ path: path + ".fromSavings", message: "Use an amount between zero and the expense." });
        } else expenses.push({ ...entry, fromSavings: value.fromSavings });
      }
    });
  }
  const paid = expenses.reduce((sum, expense) => sum + Math.round(expense.amount * 100), 0);
  if (typeof o.spent === "number" && Math.round(o.spent * 100) < paid) {
    problems.push({ path: p("spent"), message: "Total spending must include all the expenses." });
  }

  // A one-off edit can carry the original values into later months. Validate those
  // as ordinary item fields and keep calendar and sharing ids out of the template.
  let defaults: Partial<Item> | undefined;
  if (o.repeatDefaults !== undefined) {
    const allowed = ["kind", "title", "date", "end", "where", "time", "minutes", "category",
      "weight", "budget", "people", "note", "remind"];
    if (!record(o.repeatDefaults) || Object.keys(o.repeatDefaults).some((field) => !allowed.includes(field))) {
      problems.push({ path: p("repeatDefaults"), message: "Check the original series values." });
    } else if (!problems.length) {
      const checked = checkOne({ ...o, ...o.repeatDefaults, repeatDefaults: undefined }, p("repeatDefaults"), year);
      if (Array.isArray(checked)) problems.push(...checked);
      else defaults = Object.fromEntries(Object.keys(o.repeatDefaults).map((k) => [k, checked.item[k as keyof ItemExport]]));
    }
  }
  if (problems.length) return problems;

  return {
    item: {
      ...(typeof o.id === "string" && o.id ? { id: o.id } : {}),
      kind: kind as Kind,
      title: (title as string).trim(),
      date: date as string,
      end: (end as string | null) ?? null,
      where: typeof o.where === "string" && o.where.trim() ? o.where.trim() : null,
      time: typeof o.time === "string" && /^\d{2}:\d{2}$/.test(o.time) ? o.time : null,
      minutes: typeof o.minutes === "number" ? o.minutes : null,
      repeat:
        o.repeat === "yearly" || o.repeat === "monthly" ? o.repeat : ("none" as const),
      category: (category as Category) ?? KIND_CATEGORY[kind as keyof typeof KIND_CATEGORY],
      weight: (weight as Weight) ?? "normal",
      budget: typeof o.budget === "number" ? o.budget : 0,
      spent: typeof o.spent === "number" ? o.spent : paid / 100,
      people: Array.isArray(people) ? (people as string[]).map((s) => s.trim()).filter(Boolean) : [],
      note: typeof o.note === "string" ? o.note : "",
      checklist,
      links,
      expenses,
      estimates,
      setAside: o.setAside as number | undefined,
      settled: o.settled as boolean | undefined,
      paymentDue: o.paymentDue as string | null | undefined,
      completedAt: o.completedAt as string | null | undefined,
      related: o.related as string[] | undefined,
      seriesId: o.seriesId as string | undefined,
      seriesChangedAt: o.seriesChangedAt as string | undefined,
      repeatDefaults: defaults,
      repeatUntil: o.repeatUntil as string | null | undefined,
      repeatSkipped: o.repeatSkipped as string[] | undefined,
      repeatAnchor: o.repeatAnchor as string | undefined,
      remind: typeof o.remind === "string" && o.remind ? o.remind : "none",
    },
  };
}

export function parseImport(text: string, year?: number, existing: Item[] = []): ParseResult {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, problems: [{ path: "", message: "Nothing to read." }] };

  let raw: unknown;
  try {
    raw = JSON.parse(trimmed);
  } catch (e) {
    return {
      ok: false,
      problems: [{ path: "", message: e instanceof Error ? e.message : "That is not valid JSON." }],
    };
  }

  if (record(raw) && Array.isArray(raw.items) && year && raw.year !== undefined && raw.year !== year) {
    return { ok: false, problems: [{ path: "year", message: `Choose a file for ${year}.` }] };
  }
  const shaped = asArray(raw);
  if (!("list" in shaped)) return { ok: false, problems: [shaped] };
  if (!shaped.list.length) {
    return { ok: false, problems: [{ path: "", message: "No items in there." }] };
  }

  const fileCurrency = record(raw) && Array.isArray(raw.items) ? raw.currency : undefined;
  if (fileCurrency !== undefined && (typeof fileCurrency !== "string" || !isCurrency(fileCurrency))) {
    return { ok: false, problems: [{ path: "currency", message: "Unknown currency." }] };
  }
  const sources: ParsedItems["sources"] = [];
  const items: ItemExport[] = [];
  const problems: Problem[] = [];
  const byId = new Map(existing.map((item) => [item.id, item]));
  const seen = new Set<string>();
  const slots = new Map(existing.filter((i) => i.repeat && i.repeat !== "none").map((i) => [skipKey(i), i.id]));
  shaped.list.forEach((entry, i) => {
    const at = shaped.list.length > 1 ? `[${i}]` : "";
    const match = record(entry) && validId(entry.id) ? byId.get(entry.id) : undefined;
    const result = checkOne(entry, at, year, match);
    if (Array.isArray(result)) {
      problems.push(...result);
      return;
    }
    if (!record(entry)) return;
    const currency = entry.currency === undefined ? fileCurrency : entry.currency;
    if (currency !== undefined && (typeof currency !== "string" || !isCurrency(currency) ||
        (fileCurrency !== undefined && currency !== fileCurrency))) {
      problems.push({ path: at ? at + ".currency" : "currency", message: "Use a supported currency that matches the file." });
      return;
    }
    sources.push({ currency, fields: Object.keys(entry) });
    const item = result.item;
    if (item.id && seen.has(item.id)) problems.push({ path: at, message: "Duplicate plan id." });
    if (item.id) seen.add(item.id);
    if (item.repeat && item.repeat !== "none" && (item.id || item.seriesId)) {
      const slot = skipKey({ ...item, id: item.id ?? "", createdAt: "", updatedAt: "" });
      if (slots.has(slot) && slots.get(slot) !== item.id) {
        problems.push({ path: at, message: "This repeat already has an occurrence in that period." });
      }
      slots.set(slot, item.id ?? "");
    }
    items.push(item);
  });

  return problems.length ? { ok: false, problems } : { ok: true, items, sources };
}

// The parser fills in missing fields on edits. Only amounts supplied by
// the sender need confirmation. Keep all changes pending until the last OK.
export async function confirmImport(parsed: ParsedItems, plan: YearPlan, ask: AskAmounts) {
  const to = plan.currency ?? "USD";
  const result: ItemExport[] = [];
  for (const [i, item] of parsed.items.entries()) {
    const { currency, fields } = parsed.sources[i];
    if (currency === to) {
      result.push(item);
      continue;
    }
    const existing = item.id && plan.items.find(row => row.id === item.id);
    const has = (key: string) => !existing || fields.includes(key);
    if (existing && has("spent") !== has("expenses") && (existing.expenses?.length || item.expenses?.length)) {
      throw new Error("Include both spent and expenses when changing costs for " + item.title + ".");
    }
    const costs = await destinationCosts({
      title: item.title,
      budget: has("budget") ? item.budget : 0,
      spent: has("spent") ? item.spent : 0,
      expenses: has("expenses") ? item.expenses : undefined,
      estimates: has("estimates") ? item.estimates : undefined,
      setAside: has("setAside") ? item.setAside : undefined,
      repeatDefaults: existing ? undefined : item.repeatDefaults,
    }, currency ?? "", to, plan.year, ask);
    if (!costs) return null;
    result.push({
      ...item,
      budget: has("budget") ? costs.budget : item.budget,
      spent: has("spent") ? costs.spent : item.spent,
      expenses: has("expenses") ? costs.expenses : item.expenses,
      estimates: has("estimates") ? costs.estimates : item.estimates,
      setAside: has("setAside") ? costs.setAside : item.setAside,
      repeatDefaults: existing ? item.repeatDefaults : costs.repeatDefaults,
    });
  }
  return result;
}

export type ImportPlan = {
  creates: ItemExport[];
  updates: { incoming: ItemExport; existing: Item }[];
};

/** What applying this would do, worked out before anything is touched. */
export function planImport(incoming: ItemExport[], existing: Item[]): ImportPlan {
  const byId = new Map(existing.map((i) => [i.id, i]));
  const plan: ImportPlan = { creates: [], updates: [] };
  for (const one of incoming) {
    const match = one.id ? byId.get(one.id) : undefined;
    if (match) plan.updates.push({ incoming: one, existing: match });
    else plan.creates.push(one);
  }
  return plan;
}

export function applyImport(incoming: ItemExport[], existing: Item[]): Item[] {
  const now = new Date().toISOString();
  const index = new Map(existing.map((item, i) => [item.id, i]));
  const next = [...existing];
  for (const one of incoming) {
    const at = one.id ? index.get(one.id) : undefined;
    if (at === undefined) {
      next.push({ ...one, id: one.id ?? newId(), createdAt: now, updatedAt: now });
    } else {
      const current = next[at]!;
      // Import edits to a single occurrence. Its schedule and external connections
      // remain owned by the plan already here.
      next[at] = updateOccurrence(current, {
        ...one,
        seriesId: current.seriesId,
        seriesChangedAt: current.seriesChangedAt,
        repeatAnchor: current.repeatAnchor,
        repeatUntil: current.repeatUntil,
        repeatSkipped: current.repeatSkipped,
        repeatDefaults: current.repeatDefaults,
      });
    }
  }
  return next;
}

/** A year file, for the whole-year export on the storage page. */
export function yearExportText(plan: YearPlan): string {
  return JSON.stringify(plan, null, 2);
}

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

export type ItemExport = {
  id?: string;
  kind: Kind;
  title: string;
  date: string;
  end: string | null;
  where: string | null;
  time: string | null;
  minutes: number | null;
  repeat: "none" | "yearly" | "monthly";
  category: Category;
  weight: Weight;
  budget: number;
  spent: number;
  people: string[];
  note: string;
  checklist: { text: string; done: boolean }[];
  links: { title: string; source: LinkEntry["source"]; url?: string }[];
  remind: string;
};

const SOURCES: LinkEntry["source"][] = ["Gmail", "Drive", "Link"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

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
    category: item.category,
    weight: item.weight,
    budget: item.budget,
    spent: item.spent,
    people: item.people,
    note: item.note,
    checklist: item.checklist.map((c) => ({ text: c.text, done: c.done })),
    links: item.links.map((l) => ({ title: l.title, source: l.source, ...(l.url ? { url: l.url } : {}) })),
    remind: item.remind,
  };
}

export function exportText(items: Item[]): string {
  const payload = items.length === 1 ? toExport(items[0]!) : items.map(toExport);
  return JSON.stringify(payload, null, 2);
}

/** The shape, written out for a person or a model to fill in. */
export function schemaText(year: number): string {
  return JSON.stringify(
    {
      id: "optional. Include it to update something that already exists; leave it out to create.",
      kind: Object.keys(KINDS).join(" | "),
      title: "string",
      date: `${year}-03-14`,
      end: `null, or ${year}-03-21 for something that runs over a window`,
      where: "string or null",
      time: "HH:MM or null, only for an appointment",
      minutes: "number or null, how long it runs",
      repeat: "none | yearly | monthly",
      category: Object.keys(CATEGORIES).join(" | "),
      weight: Object.keys(WEIGHTS).join(" | "),
      budget: 0,
      spent: 0,
      people: ["string"],
      note: "string. What you have decided and why.",
      checklist: [{ text: "string", done: false }],
      links: [{ title: "string", source: "Gmail | Drive | Link", url: "optional" }],
      remind: "none | On the day | 1 week before | 2 weeks before | 1 month before | 3 months before",
    },
    null,
    2,
  );
}

export type Problem = { path: string; message: string };

export type ParseResult =
  | { ok: true; items: ItemExport[] }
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

function checkOne(raw: unknown, at: string): { item: ItemExport } | Problem[] {
  const problems: Problem[] = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return [{ path: at, message: "Expected an object." }];
  }
  const o = raw as Record<string, unknown>;
  const p = (f: string) => (at ? `${at}.${f}` : f);

  const kind = o.kind;
  if (typeof kind !== "string" || !(kind in KINDS)) {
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
  if (typeof date !== "string" || !DATE.test(date) || Number.isNaN(Date.parse(date))) {
    problems.push({ path: p("date"), message: "Required, as yyyy-mm-dd." });
  }

  const end = o.end ?? null;
  if (end !== null) {
    if (typeof end !== "string" || !DATE.test(end) || Number.isNaN(Date.parse(end))) {
      problems.push({ path: p("end"), message: "Must be null or a yyyy-mm-dd date." });
    } else if (typeof date === "string" && end < date) {
      problems.push({ path: p("end"), message: "Cannot be before the start date." });
    }
  }

  const category = o.category;
  if (category !== undefined && (typeof category !== "string" || !(category in CATEGORIES))) {
    problems.push({
      path: p("category"),
      message: `Must be one of ${Object.keys(CATEGORIES).join(", ")}.`,
    });
  }

  const weight = o.weight;
  if (weight !== undefined && (typeof weight !== "string" || !(weight in WEIGHTS))) {
    problems.push({
      path: p("weight"),
      message: `Must be one of ${Object.keys(WEIGHTS).join(", ")}.`,
    });
  }

  for (const f of ["budget", "spent"] as const) {
    const v = o[f];
    if (v !== undefined && (typeof v !== "number" || !Number.isFinite(v) || v < 0)) {
      problems.push({ path: p(f), message: "Must be a number of zero or more." });
    }
  }

  const people = o.people;
  if (people !== undefined && (!Array.isArray(people) || people.some((x) => typeof x !== "string"))) {
    problems.push({ path: p("people"), message: "Must be an array of names." });
  }

  const checklist = o.checklist;
  if (checklist !== undefined) {
    if (!Array.isArray(checklist)) {
      problems.push({ path: p("checklist"), message: "Must be an array." });
    } else {
      checklist.forEach((c, i) => {
        if (!c || typeof c !== "object" || typeof (c as { text?: unknown }).text !== "string") {
          problems.push({ path: `${p("checklist")}[${i}]`, message: "Needs a text string." });
        }
      });
    }
  }

  const links = o.links;
  if (links !== undefined) {
    if (!Array.isArray(links)) {
      problems.push({ path: p("links"), message: "Must be an array." });
    } else {
      links.forEach((l, i) => {
        const ln = l as { title?: unknown; source?: unknown };
        if (!l || typeof l !== "object" || typeof ln.title !== "string") {
          problems.push({ path: `${p("links")}[${i}]`, message: "Needs a title string." });
        } else if (ln.source !== undefined && !SOURCES.includes(ln.source as LinkEntry["source"])) {
          problems.push({
            path: `${p("links")}[${i}].source`,
            message: `Must be one of ${SOURCES.join(", ")}.`,
          });
        }
      });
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
      spent: typeof o.spent === "number" ? o.spent : 0,
      people: Array.isArray(people) ? (people as string[]).map((s) => s.trim()).filter(Boolean) : [],
      note: typeof o.note === "string" ? o.note : "",
      checklist: Array.isArray(checklist)
        ? (checklist as { text: string; done?: boolean }[]).map((c) => ({
            text: c.text.trim(),
            done: Boolean(c.done),
          }))
        : [],
      links: Array.isArray(links)
        ? (links as { title: string; source?: LinkEntry["source"]; url?: string }[]).map((l) => ({
            title: l.title.trim(),
            source: l.source ?? "Link",
            ...(l.url ? { url: l.url } : {}),
          }))
        : [],
      remind: typeof o.remind === "string" && o.remind ? o.remind : "none",
    },
  };
}

export function parseImport(text: string): ParseResult {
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

  const shaped = asArray(raw);
  if (!("list" in shaped)) return { ok: false, problems: [shaped] };
  if (!shaped.list.length) {
    return { ok: false, problems: [{ path: "", message: "No items in there." }] };
  }

  const items: ItemExport[] = [];
  const problems: Problem[] = [];
  shaped.list.forEach((entry, i) => {
    const at = shaped.list.length > 1 ? `[${i}]` : "";
    const result = checkOne(entry, at);
    if (Array.isArray(result)) problems.push(...result);
    else items.push(result.item);
  });

  return problems.length ? { ok: false, problems } : { ok: true, items };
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

function entries(list: { text: string; done: boolean }[]): ChecklistEntry[] {
  return list.map((c) => ({ id: newId("c"), text: c.text, done: c.done }));
}

function linkEntries(list: ItemExport["links"]): LinkEntry[] {
  return list.map((l) => ({ id: newId("l"), title: l.title, source: l.source, ...(l.url ? { url: l.url } : {}) }));
}

/**
 * Fold the import into the year. An update keeps the existing item's id and its
 * calendar event, because those belong to this app and not to the pasted text.
 */
export function applyImport(incoming: ItemExport[], existing: Item[]): Item[] {
  const now = new Date().toISOString();
  const byId = new Map(existing.map((i) => [i.id, i]));
  const next = [...existing];

  for (const one of incoming) {
    const match = one.id ? byId.get(one.id) : undefined;
    const common = {
      kind: one.kind,
      title: one.title,
      date: one.date,
      end: one.end,
      where: one.where,
      time: one.time,
      minutes: one.minutes,
      repeat: one.repeat,
      category: one.category,
      weight: one.weight,
      budget: one.budget,
      spent: one.spent,
      people: one.people,
      note: one.note,
      checklist: entries(one.checklist),
      links: linkEntries(one.links),
      remind: one.remind,
      updatedAt: now,
    };

    if (match) {
      const at = next.findIndex((i) => i.id === match.id);
      next[at] = { ...match, ...common };
    } else {
      next.push({
        ...common,
        id: one.id ?? newId(),
        createdAt: now,
      });
    }
  }

  return next;
}

/** A year file, for the whole-year export on the storage page. */
export function yearExportText(plan: YearPlan): string {
  return JSON.stringify(
    { schemaVersion: plan.schemaVersion, year: plan.year, items: plan.items.map(toExport) },
    null,
    2,
  );
}

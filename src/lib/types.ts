/*
 * Module: types
 * Purpose: the shape of a year and everything in it.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * One object type covers a birthday, a trip, a project and a bill. That is the
 * whole premise of the app, so it lives in one place and nothing else gets to
 * invent its own shape.
 */

export const KINDS = {
  celebration: { label: "Celebration", emoji: "\u{1F389}", tone: "pink" },
  trip: { label: "Trip", emoji: "✈️", tone: "blue" },
  project: { label: "Project", emoji: "\u{1F528}", tone: "violet" },
  milestone: { label: "Milestone", emoji: "\u{1F3C1}", tone: "green" },
  money: { label: "Money", emoji: "\u{1F4B0}", tone: "amber" },
  routine: { label: "Routine", emoji: "\u{1F501}", tone: "orange" },
} as const;

export type Kind = keyof typeof KINDS;
export const KIND_KEYS = Object.keys(KINDS) as Kind[];

/*
 * Category answers a different question from kind. Kind is the subject - a
 * trip, a bill, a birthday. Category is what sort of commitment it is, which
 * is what you actually filter on when you are deciding what to do this week.
 * A trip and a bill can both be events; a trip and an exam can both be things
 * you have to prepare for.
 */
export const CATEGORIES = {
  event: { label: "Event", hint: "It happens on a day whether you act or not." },
  task: { label: "Task", hint: "Something to get done." },
  project: { label: "Project", hint: "Runs over weeks and has parts." },
  goal: { label: "Goal", hint: "Something to reach by a date." },
} as const;

export type Category = keyof typeof CATEGORIES;
export const CATEGORY_KEYS = Object.keys(CATEGORIES) as Category[];

/** How much of your year it is allowed to take up. */
export const WEIGHTS = {
  minor: { label: "Minor", hint: "An hour, a phone call, a transfer." },
  normal: { label: "Normal", hint: "An ordinary thing with ordinary effort." },
  major: { label: "Major", hint: "It shapes the month around it." },
} as const;

export type Weight = keyof typeof WEIGHTS;
export const WEIGHT_KEYS = Object.keys(WEIGHTS) as Weight[];

/** A sensible category for a kind, used when nothing says otherwise. */
export const KIND_CATEGORY: Record<Kind, Category> = {
  celebration: "event",
  trip: "event",
  project: "project",
  milestone: "goal",
  money: "task",
  routine: "task",
};

export type ChecklistEntry = { id: string; text: string; done: boolean };

export type LinkEntry = {
  id: string;
  title: string;
  source: "Gmail" | "Drive" | "Link";
  url?: string;
};

export type Item = {
  id: string;
  kind: Kind;
  title: string;
  /** ISO date, yyyy-mm-dd. The day it happens, or the day it starts. */
  date: string;
  /** ISO date for anything that runs over a window. Null for a single day. */
  end: string | null;
  where: string | null;
  category: Category;
  weight: Weight;
  budget: number;
  spent: number;
  people: string[];
  note: string;
  checklist: ChecklistEntry[];
  links: LinkEntry[];
  remind: string;
  /** Set once the item has been written to the Anno calendar in Google. */
  calendarEventId?: string;

  /** Set while the item is on the shared calendar. Absent means nobody sees it. */
  sharedEventId?: string;
  createdAt: string;
  updatedAt: string;
};

export type YearPlan = {
  schemaVersion: 1;
  year: number;
  items: Item[];
  updatedAt: string;
};

export type Account = {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
};

/** Where the plan file is kept. Local is the fallback when Drive is not connected. */
export type StorageMode = "drive" | "local";

export function emptyYear(year: number): YearPlan {
  return {
    schemaVersion: 1,
    year,
    items: [],
    updatedAt: new Date().toISOString(),
  };
}

export function newId(prefix = "i"): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Fill in anything a stored file predates. Plans live in the user's own Drive
 * and nobody is going to run a migration on them, so every read goes through
 * here and a file written months ago stays readable forever.
 */
export function hydrate(plan: YearPlan): YearPlan {
  return {
    ...plan,
    items: plan.items.map((raw) => {
      const item = raw as Item;
      return {
        ...item,
        category: item.category ?? KIND_CATEGORY[item.kind] ?? "event",
        weight: item.weight ?? "normal",
        checklist: item.checklist ?? [],
        links: item.links ?? [],
        people: item.people ?? [],
      };
    }),
  };
}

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
  trip: { label: "Trip", emoji: "\u2708\ufe0f", tone: "blue" },
  project: { label: "Project", emoji: "\u{1F528}", tone: "violet" },
  milestone: { label: "Milestone", emoji: "\u{1F3C1}", tone: "green" },
  money: { label: "Money", emoji: "\u{1F4B0}", tone: "amber" },
  routine: { label: "Routine", emoji: "\u{1F501}", tone: "orange" },
  gift: { label: "Gift", emoji: "\u{1F381}", tone: "rose" },
  contribution: { label: "Contribution", emoji: "\u{1F91D}", tone: "teal" },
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
  appointment: {
    label: "Appointment",
    hint: "A slot with a time, and usually somebody on the other side of it.",
  },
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
  /*
   * A gift and a contribution are both money you owe somebody by a date, so
   * they behave like a task: the day arrives whether or not you have paid.
   */
  gift: "task",
  contribution: "task",
};

export type ChecklistEntry = { id: string; text: string; done: boolean; due?: string | null };
export type Expense = { id: string; label: string; amount: number; fromSavings?: number };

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
  /*
   * ISO date, yyyy-mm-dd: the day it happens, or the day it starts. Empty for
   * a someday intention - something you mean to do this year without having
   * decided when. Undated plans are deliberately excluded from the months,
   * what is coming up, and anything that writes to a calendar.
   */
  date: string;
  /** ISO date for anything that runs over a window. Null for a single day. */
  end: string | null;
  where: string | null;

  /*
   * An appointment has a clock time; most of a year does not. Absent means the
   * item is a whole day, which is what a birthday or a deadline actually is,
   * and is also what decides whether the calendar gets a timed event.
   */
  time?: string | null;
  minutes?: number | null;

  category: Category;
  weight: Weight;
  budget: number;
  spent: number;
  setAside?: number;
  settled?: boolean;
  paymentDue?: string | null;
  expenses?: Expense[];
  estimates?: Expense[];
  completedAt?: string | null;

  /*
   * Where this started out, kept the first time a dated plan is moved. Only
   * the first: the year in review wants to know whether the year went to
   * plan, and something rescheduled three times still only slipped from the
   * day it was originally meant to happen.
   */
  movedFrom?: string;
  people: string[];
  note: string;
  checklist: ChecklistEntry[];
  links: LinkEntry[];
  remind: string;
  /** Set once the item has been written to the Anno calendar in Google. */
  calendarEventId?: string;
  sourceCalendarId?: string;
  sourceEventId?: string;

  /** Set while the item is on the shared calendar. Absent means nobody sees it. */
  sharedEventId?: string;

  /**
   * Fields kept off the shared copy. Recorded per plan rather than globally,
   * because "they can see the trip but not what it cost" is a decision about
   * that trip, not about sharing in general.
   */
  shareHides?: ("money" | "note")[];

  /** "yearly" or "monthly" if this keeps going. See lib/repeat. */
  repeat?: "none" | "yearly" | "monthly";

  /** Ties a copy back to the item the series started from. */
  seriesId?: string;
  seriesChangedAt?: string;
  repeatUntil?: string | null;
  repeatSkipped?: string[];
  repeatAnchor?: string;
  /** Series values before an exception to a single occurrence. */
  repeatDefaults?: Partial<Item>;

  /*
   * Other items this one is tied to - the trip the flight belongs to, the
   * birthday the cake is for. Written on one side only and read from both, so
   * the two directions cannot disagree with each other.
   */
  related?: string[];
  createdAt: string;
  updatedAt: string;
};

/*
 * A budget is a plan for money over a period, and the period is either the
 * whole year or one month of it. Anything shorter than a month is a shopping
 * list, and anything longer than a year is somebody else's app.
 *
 * A line either stands on its own - rent, airtime, Netflix - or points at an
 * item, in which case the item owns the figures and the line only reports
 * them. That direction matters: you update the trip's spend on the trip, where
 * you are already looking, and the budget follows. The other way round you
 * would be keeping the same number in two places.
 */
export type BudgetLine = {
  id: string;
  label: string;
  planned: number;
  actual: number;
  done: boolean;
  itemId?: string;
};

export type IncomeLine = {
  id: string;
  label: string;
  expected: number;
  received: number;
};

export type Budget = {
  id: string;
  name: string;
  /** null for the whole year, otherwise 1 to 12. */
  month: number | null;
  income: IncomeLine[];
  lines: BudgetLine[];
  note: string;
  createdAt: string;
  updatedAt: string;
};

/** A plan that was deleted, and when. Kept so a merge cannot resurrect it. */
export type Removal = { id: string; at: string };

export type YearPlan = {
  schemaVersion: 1;
  year: number;
  items: Item[];
  /** Tombstones. Absent on years written before merging existed. */
  removed?: Removal[];
  budgets?: Budget[];
  skipped?: string[];
  /** ISO code. On the plan rather than the device, so it is the same everywhere. */
  currency?: string;
  updatedAt: string;
};

export type Account = {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
};

/** Where the plan file is kept. Local holds the demo. Device holds personal browser data. */
export type StorageMode = "drive" | "local" | "device";

export function emptyYear(year: number): YearPlan {
  return {
    schemaVersion: 1,
    year,
    items: [],
    budgets: [],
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
  // Older files only recorded settlement on the linked budget line.
  const paid = new Set((plan.budgets ?? []).flatMap((b) => b.lines.filter((l) => l.done && l.itemId).map((l) => l.itemId)));
  return {
    ...plan,
    budgets: plan.budgets ?? [],
    items: plan.items.map((raw) => {
      const item = raw as Item;
      return {
        ...item,
        settled: item.settled ?? (paid.has(item.id) || undefined),
        category: item.category ?? KIND_CATEGORY[item.kind] ?? "event",
        weight: item.weight ?? "normal",
        checklist: item.checklist ?? [],
        links: item.links ?? [],
        people: item.people ?? [],
        related: item.related ?? [],
        repeat: item.repeat ?? "none",
      };
    }),
  };
}

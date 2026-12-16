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
  budget: number;
  spent: number;
  people: string[];
  note: string;
  checklist: ChecklistEntry[];
  links: LinkEntry[];
  remind: string;
  /** Set once the item has been written to the Anno calendar in Google. */
  calendarEventId?: string;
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

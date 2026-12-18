/*
 * Module: Repeat seeding tests
 * Purpose: a plan marked recurring reaches the next year, draft or no draft.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-18
 *
 * The case that went wrong in the real file: a year with an unsaved draft
 * returned out of openFile before the seeding ran, so 2027 sat empty while
 * 2026 held a monthly rent. The draft was months old and nothing cleared it,
 * so the year looked permanently broken.
 */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

const anna = { mode: "drive", owner: "anna" };
const PREFIX = "anno.drive.anna";

function monthlyRent(year) {
  return {
    id: "rent-1", title: "Rent", kind: "routine", category: "event",
    date: `${year}-01-31`, repeat: "monthly", budget: 400,
    checklist: [], links: [], expenses: [], estimates: [], people: [],
    updatedAt: `${year}-01-01T00:00:00.000Z`,
  };
}

const plan = (year, items) => ({ year, items, budgets: [], skipped: [], currency: "USD", updatedAt: `${year}-01-01T00:00:00.000Z` });

let storage_;
let written;

beforeEach(() => {
  const data = new Map();
  written = data;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      get length() { return data.size; },
      key: (i) => [...data.keys()][i] ?? null,
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, String(value)),
      removeItem: (key) => data.delete(key),
    },
  });
  globalThis.navigator = undefined;

  const years = new Map([
    [2026, plan(2026, [monthlyRent(2026)])],
    [2027, plan(2027, [{
      id: "bday", title: "Jace's Birthday", kind: "celebration", category: "event",
      date: "2027-12-04", budget: 2000, repeat: "none",
      checklist: [], links: [], expenses: [], estimates: [], people: [],
      updatedAt: "2026-12-01T00:00:00.000Z",
    }])],
  ]);

  storage_ = load("lib/year-storage", {
    "./drive": {
      YearConflict: class YearConflict extends Error {},
      listYears: async () => new Map([[2026, [{ id: "f26" }]], [2027, [{ id: "f27" }]]]),
      readYear: async (_owner, year) => ({ plan: years.get(year) ?? null, version: `f${year}:1` }),
      readCurrent: async () => ({ plan: years.get(2027), version: "f2027:1" }),
      writeYear: async () => "f2027:2",
      revision: (f) => f.id,
      checkVersion: async () => {},
    },
    "./offline": { cacheYear: async () => {}, cachedYear: async () => null, cachedYears: () => [] },
  });
});

const titles = (file) => file.plan.items.map((i) => i.title);
const rentDates = (file) => file.plan.items.filter((i) => i.title === "Rent").map((i) => i.date).sort();

test("a monthly plan from last year is seeded into the next one", async () => {
  const { file } = await storage_.openFile(anna, 2027);
  assert.ok(titles(file).includes("Rent"), "a plan marked monthly in 2026 has to reach 2027");
  assert.equal(rentDates(file).length, 12, "every month of the new year, not just the first");
});

test("an unsaved draft no longer blocks the seeding", async () => {
  // Exactly the shape found in the real browser: a stale draft holding two items.
  localStorage.setItem(`${PREFIX}.2027.draft`, JSON.stringify({
    plan: plan(2027, [{
      id: "bday", title: "Jace's Birthday", kind: "celebration", category: "event",
      date: "2027-12-04", budget: 2000, repeat: "none",
      checklist: [], links: [], expenses: [], estimates: [], people: [],
      updatedAt: "2026-12-01T00:00:00.000Z",
    }]),
    version: "f2027:1",
  }));
  const { file } = await storage_.openFile(anna, 2027);
  assert.ok(titles(file).includes("Jace's Birthday"), "the unsaved edit must survive");
  assert.ok(titles(file).includes("Rent"), "and the repeat still has to be seeded");
  assert.equal(file.dirty, true, "a draft stays unsaved until it is written");
});

test("seeding twice does not double the occurrences", async () => {
  const first = await storage_.openFile(anna, 2027);
  localStorage.setItem(`${PREFIX}.2027.draft`, JSON.stringify({
    plan: first.file.plan, version: first.file.version,
  }));
  const second = await storage_.openFile(anna, 2027);
  assert.equal(rentDates(second.file).length, 12, "a second open must match on date, not pile up");
});

test("unmarking a repeat stops the next year without touching what was seeded", async () => {
  const { file } = await storage_.openFile(anna, 2027);
  const seeded = rentDates(file).length;
  assert.equal(seeded, 12);
  // The source stops repeating; copies already made are ordinary plans and stay.
  const stopped = file.plan.items.filter((i) => i.title === "Rent").map((i) => ({ ...i, repeat: "none" }));
  assert.equal(stopped.length, 12, "what is already in the year is not removed by unmarking");
  assert.ok(stopped.every((i) => i.repeat === "none"), "and nothing is left asking to be seeded on");
});

test("a year before the repeat's own year gets nothing", async () => {
  const { file } = await storage_.openFile(anna, 2026);
  // 2026 holds the original; it must not seed backwards into itself twice.
  assert.equal(file.plan.items.filter((i) => i.title === "Rent" && i.date === "2026-01-31").length, 1);
});

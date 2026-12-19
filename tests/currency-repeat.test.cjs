/*
 * Module: Currency and recurrence tests
 * Purpose: a repeat copied into a year with a different currency is never
 *          seeded at last year's number without being confirmed.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-19
 */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

function fakeIndexedDb() {
  const data = new Map();
  const later = (req, value) => {
    queueMicrotask(() => {
      req.result = value;
      req.onsuccess?.();
    });
    return req;
  };
  const store = {
    get: (k) => later({}, data.get(k)),
    put: (v, k) => later({}, data.set(k, v)),
    delete: (k) => later({}, data.delete(k)),
  };
  const db = {
    objectStoreNames: { contains: () => true },
    createObjectStore: () => store,
    transaction: () => ({ objectStore: () => store }),
  };
  return { open: () => { const req = {}; queueMicrotask(() => { req.result = db; req.onsuccess?.(); }); return req; } };
}

const anna = { mode: "drive", owner: "anna" };
const PREFIX = "anno.drive.anna";

const rent = (over = {}) => ({
  id: "rent", title: "Rent", kind: "routine", category: "home", repeat: "monthly",
  date: "2026-01-01", budget: 400, spent: 0, weight: "normal",
  checklist: [], links: [], expenses: [], estimates: [], people: [],
  createdAt: "2026-01-01", updatedAt: "2026-01-01", ...over,
});

const year = (y, items = [], currency = "USD") =>
  ({ year: y, items, currency, skipped: [], budgets: [], updatedAt: "2026-12-18T00:00:00.000Z" });

let storage_;
let offline_;

beforeEach(() => {
  const data = new Map();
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
  const idb = fakeIndexedDb();
  globalThis.indexedDB = idb;
  globalThis.window = { crypto: globalThis.crypto, indexedDB: idb };
  offline_ = load("lib/offline");
  storage_ = load("lib/year-storage");
});

test("opening from cache does not carry a USD amount into a rand year", async () => {
  await offline_.cacheYear(PREFIX, year(2026, [rent()], "USD"), "prev:1");
  await offline_.cacheYear(PREFIX, year(2027, [], "ZAR"), "file:1");
  const opened = await storage_.openCached(anna, 2027);
  const seeded = opened.file.plan.items.filter((i) => i.id !== "rent" || true);
  assert.equal(seeded.length, 0, "nothing is seeded at R400 behind the user's back");
  assert.equal(opened.deferred, true, "the decision is recorded as still owed");
});

test("opening from cache still seeds a repeat when the currency matches", async () => {
  await offline_.cacheYear(PREFIX, year(2026, [rent()], "USD"), "prev:1");
  await offline_.cacheYear(PREFIX, year(2027, [], "USD"), "file:1");
  const opened = await storage_.openCached(anna, 2027);
  assert.ok(opened.file.plan.items.length > 0, "same currency asks nothing, so it seeds as before");
  assert.equal(opened.deferred, false);
});

test("a free repeat crosses currencies without a decision", async () => {
  await offline_.cacheYear(PREFIX, year(2026, [rent({ id: "bday", title: "Jace birthday", budget: 0 })], "USD"), "prev:1");
  await offline_.cacheYear(PREFIX, year(2027, [], "ZAR"), "file:1");
  const opened = await storage_.openCached(anna, 2027);
  assert.ok(opened.file.plan.items.length > 0, "no money, no question");
  assert.equal(opened.deferred, false);
});

test("an unsaved draft does not seed a repeat across currencies either", async () => {
  await offline_.cacheYear(PREFIX, year(2026, [rent()], "USD"), "prev:1");
  localStorage.setItem(
    "anno.drive.anna.2027.draft",
    JSON.stringify({ plan: year(2027, [], "ZAR"), version: "file:1", base: year(2027, [], "ZAR") }),
  );
  const opened = await storage_.openCached(anna, 2027, true);
  assert.ok(opened, "the draft still opens");
  assert.equal(opened.file.plan.items.length, 0, "no R400 written into the draft");
  assert.equal(opened.deferred, true);
});

/*
 * The guard first asked only about the budget, so a plan whose money sat in
 * an itemised estimate looked free and was copied across unchanged.
 */
test("a plan with no budget but an estimate still waits for a decision", async () => {
  const estimated = rent({
    budget: 0,
    estimates: [{ id: "e1", label: "Deposit", amount: 400 }],
  });
  await offline_.cacheYear(PREFIX, year(2026, [estimated], "USD"), "prev:1");
  await offline_.cacheYear(PREFIX, year(2027, [], "ZAR"), "file:1");
  const opened = await storage_.openCached(anna, 2027);
  assert.equal(opened.file.plan.items.length, 0, "no R400 estimate written into the rand year");
  assert.equal(opened.deferred, true);
});

/*
 * The other half of the same rule. A new occurrence starts with nothing set
 * aside and nothing spent, so those carry no question across a currency -
 * only the amounts copyFor actually copies do, which is why the estimate
 * above is the one that got through.
 */
test("savings against last year's copy raise no question in the new one", async () => {
  const saving = rent({ budget: 0, setAside: 250, spent: 0 });
  await offline_.cacheYear(PREFIX, year(2026, [saving], "USD"), "prev:1");
  await offline_.cacheYear(PREFIX, year(2027, [], "ZAR"), "file:1");
  const opened = await storage_.openCached(anna, 2027);
  assert.equal(opened.file.plan.items.length, 12, "each copy starts at nothing set aside");
  assert.equal(opened.deferred, false);
  assert.ok(opened.file.plan.items.every((i) => !i.setAside), "and none inherits the 250");
});

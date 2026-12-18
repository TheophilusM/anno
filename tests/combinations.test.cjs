/*
 * Module: Combination tests
 * Purpose: the states that cross inside openFile, where the single-feature tests do not look.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-19
 *
 * Repeats had tests. Drafts had tests. Nothing opened a year that had both,
 * and that is exactly where recurring plans quietly stopped reaching the next
 * year on the real file. These cross the dimensions openFile actually
 * combines - draft or not, cached or not, reachable or not - rather than
 * adding more depth to any one of them.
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
  return {
    open: () => {
      const req = {};
      queueMicrotask(() => {
        req.result = db;
        req.onsuccess?.();
      });
      return req;
    },
  };
}

const anna = { mode: "drive", owner: "anna" };
const PREFIX = "anno.drive.anna";

const item = (over) => ({
  kind: "routine", category: "event", repeat: "none", budget: 0,
  checklist: [], links: [], expenses: [], estimates: [], people: [],
  updatedAt: "2026-01-01T00:00:00.000Z", ...over,
});

const rent = (year) => item({
  id: "rent-1", title: "Rent", date: `${year}-01-31`, repeat: "monthly", budget: 400,
});

const birthday = item({ id: "bday", title: "Jace's Birthday", date: "2027-12-04", budget: 2000 });

const plan = (year, items) => ({
  year, items, budgets: [], skipped: [], currency: "USD",
  updatedAt: `${year}-01-01T00:00:00.000Z`,
});

let storage_;
let offline_;
let reachable;

beforeEach(() => {
  const data = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      get length() { return data.size; },
      key: (i) => [...data.keys()][i] ?? null,
      getItem: (k) => (data.has(k) ? data.get(k) : null),
      setItem: (k, v) => data.set(k, String(v)),
      removeItem: (k) => data.delete(k),
    },
  });
  const idb = fakeIndexedDb();
  globalThis.indexedDB = idb;
  globalThis.window = { crypto: globalThis.crypto, indexedDB: idb };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true } });

  reachable = true;
  const years = new Map([[2026, plan(2026, [rent(2026)])], [2027, plan(2027, [birthday])]]);
  const refuse = () => { throw new Error("offline"); };

  offline_ = load("lib/offline");
  storage_ = load("lib/year-storage", {
    "./drive": {
      YearConflict: class YearConflict extends Error {},
      listYears: async () => (reachable ? new Map([[2026, [{ id: "f26" }]], [2027, [{ id: "f27" }]]]) : refuse()),
      readYear: async (_o, year) => (reachable ? { plan: years.get(year) ?? null, version: `f${year}:1` } : refuse()),
      readCurrent: async () => ({ plan: years.get(2027), version: "f2027:1" }),
      writeYear: async () => "f2027:2",
      revision: (f) => f.id,
      checkVersion: async () => {},
    },
  });
});

const titles = (file) => file.plan.items.map((i) => i.title);
const rents = (file) => file.plan.items.filter((i) => i.title === "Rent");

/* ---- draft x repeats ---- */

test("no draft, reachable: the repeat is seeded", async () => {
  const { file } = await storage_.openFile(anna, 2027);
  assert.equal(rents(file).length, 12);
});

test("draft present, reachable: the repeat is still seeded and the edit survives", async () => {
  localStorage.setItem(`${PREFIX}.2027.draft`, JSON.stringify({ plan: plan(2027, [birthday]), version: "f2027:1" }));
  const { file } = await storage_.openFile(anna, 2027);
  assert.ok(titles(file).includes("Jace's Birthday"));
  assert.equal(rents(file).length, 12, "this is the crossing that was broken on the real file");
});

/* ---- offline x repeats ---- */

test("no network, working from the device copy: the repeat is still seeded", async () => {
  // Fill the cache while Drive is up, then take it away.
  await offline_.cacheYear(PREFIX, plan(2026, [rent(2026)]), "f2026:1");
  await offline_.cacheYear(PREFIX, plan(2027, [birthday]), "f2027:1");
  reachable = false;
  const { file, incomplete } = await storage_.openFile(anna, 2027);
  assert.equal(incomplete, true, "an unconfirmed year has to say so");
  assert.equal(rents(file).length, 12, "a year nobody can reach still owes last year's repeats");
});

/* ---- cache-first paint x repeats ---- */

test("the fast paint shows the repeats too, so they do not appear a second later", async () => {
  await offline_.cacheYear(PREFIX, plan(2026, [rent(2026)]), "f2026:1");
  await offline_.cacheYear(PREFIX, plan(2027, [birthday]), "f2027:1");
  const quick = await storage_.openCached(anna, 2027);
  assert.ok(quick, "a cached year has something to paint");
  assert.equal(rents(quick.file).length, 12);
  assert.equal(quick.file.dirty, false, "painting is not an edit");
});

test("the fast paint and the real open agree on what is in the year", async () => {
  await offline_.cacheYear(PREFIX, plan(2026, [rent(2026)]), "f2026:1");
  await offline_.cacheYear(PREFIX, plan(2027, [birthday]), "f2027:1");
  const quick = await storage_.openCached(anna, 2027);
  const real = await storage_.openFile(anna, 2027);
  assert.deepEqual(
    titles(quick.file).sort(),
    titles(real.file).sort(),
    "a paint that disagrees with the real copy is a flicker the person has to interpret",
  );
});

/* ---- draft x cache-first ---- */

test("a draft is never replaced by a saved copy on the fast path", async () => {
  await offline_.cacheYear(PREFIX, plan(2027, [birthday]), "f2027:1");
  localStorage.setItem(`${PREFIX}.2027.draft`, JSON.stringify({
    plan: plan(2027, [birthday, item({ id: "new", title: "Unsaved thing", date: "2027-05-01" })]),
    version: "f2027:1",
  }));
  const quick = await storage_.openCached(anna, 2027);
  if (quick) {
    assert.ok(titles(quick.file).includes("Unsaved thing"), "unsaved work cannot be painted over");
    assert.equal(quick.file.dirty, true);
  }
});

/* ---- skipping x reopening ---- */

test("an occurrence skipped on purpose does not grow back on the next open", async () => {
  const first = await storage_.openFile(anna, 2027);
  const march = rents(first.file).find((i) => i.date.startsWith("2027-03"));
  assert.ok(march, "March is one of the seeded months");
  const kept = first.file.plan.items.filter((i) => i !== march);
  localStorage.setItem(`${PREFIX}.2027.draft`, JSON.stringify({
    plan: { ...first.file.plan, items: kept, skipped: [`rent-1|2027-03`] },
    version: first.file.version,
  }));
  const again = await storage_.openFile(anna, 2027);
  assert.equal(
    rents(again.file).filter((i) => i.date.startsWith("2027-03")).length,
    0,
    "seeding must respect a month that was deliberately dropped",
  );
  assert.equal(rents(again.file).length, 11);
});

/* ---- undated plans x seeding ---- */

test("a Someday plan with no date does not throw the year open", async () => {
  localStorage.setItem(`${PREFIX}.2027.draft`, JSON.stringify({
    plan: plan(2027, [birthday, item({ id: "someday", title: "Learn to sail", date: undefined })]),
    version: "f2027:1",
  }));
  const { file } = await storage_.openFile(anna, 2027);
  assert.ok(titles(file).includes("Learn to sail"));
  assert.equal(rents(file).length, 12, "and it does not stop the seeding either");
});

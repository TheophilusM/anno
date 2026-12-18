/*
 * Module: Cache-first tests
 * Purpose: the device copy that goes on screen while Drive is still answering.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-18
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
const year = (y, items = []) => ({ year: y, items, updatedAt: "2026-12-18T00:00:00.000Z" });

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

test("with nothing cached there is nothing to show first", async () => {
  assert.equal(await storage_.openCached(anna, 2027), null);
});

test("a cached year opens in the shape openFile returns", async () => {
  await offline_.cacheYear(PREFIX, year(2027, [{ id: "a", title: "Cape Town" }]), "file:7");
  const opened = await storage_.openCached(anna, 2027);
  assert.equal(opened.file.plan.items[0].title, "Cape Town");
  assert.equal(opened.file.version, "file:7");
  assert.equal(opened.file.dirty, false, "a copy that was never edited is not dirty");
  assert.equal(opened.deferred, false);
});

test("the copy is flagged incomplete, because Drive has not confirmed it", async () => {
  await offline_.cacheYear(PREFIX, year(2027), "file:7");
  const opened = await storage_.openCached(anna, 2027);
  assert.equal(opened.incomplete, true);
});

test("base is set, so an edit made on the copy can still be merged", async () => {
  await offline_.cacheYear(PREFIX, year(2027, [{ id: "a" }]), "file:7");
  const opened = await storage_.openCached(anna, 2027);
  assert.ok(opened.file.base, "without a base a conflicting save cannot merge and simply fails");
  assert.equal(opened.file.base.year, 2027);
});

test("other cached years come along, and the open one is not among them", async () => {
  await offline_.cacheYear(PREFIX, year(2026), "a");
  await offline_.cacheYear(PREFIX, year(2027), "b");
  await offline_.cacheYear(PREFIX, year(2028), "c");
  const opened = await storage_.openCached(anna, 2027);
  assert.deepEqual(opened.others.map((p) => p.year).sort(), [2026, 2028]);
  assert.deepEqual(opened.years, [2026, 2027, 2028]);
});

test("a year with no copy of its own still lists what the device holds", async () => {
  await offline_.cacheYear(PREFIX, year(2026), "a");
  // 2027 itself is not cached, so there is nothing to paint.
  assert.equal(await storage_.openCached(anna, 2027), null);
});

test("device and demo workspaces have no cache-first path", async () => {
  await offline_.cacheYear("anno.device", year(2027), "a");
  assert.equal(await storage_.openCached({ mode: "device" }, 2027), null);
  assert.equal(await storage_.openCached({ mode: "local" }, 2027), null);
});

test("one account never paints another's year", async () => {
  await offline_.cacheYear(PREFIX, year(2027, [{ id: "a", title: "Cape Town" }]), "file:7");
  assert.equal(await storage_.openCached({ mode: "drive", owner: "pat" }, 2027), null);
});

test("a copy past the week is not painted", async () => {
  const realNow = Date.now;
  Date.now = () => realNow() - 8 * 86_400_000;
  await offline_.cacheYear(PREFIX, year(2027), "file:7");
  Date.now = realNow;
  assert.equal(await storage_.openCached(anna, 2027), null);
});

test("items come back hydrated, not as the raw JSON that went in", async () => {
  await offline_.cacheYear(PREFIX, year(2027, [{ id: "a", title: "Cape Town", date: "2027-03-01" }]), "file:7");
  const opened = await storage_.openCached(anna, 2027);
  const item = opened.file.plan.items[0];
  assert.ok(Array.isArray(item.checklist), "hydrate fills the fields the UI reads without guarding");
  assert.ok(Array.isArray(item.links));
  assert.equal(item.weight, "normal", "and the defaults the raw JSON never carried");
});

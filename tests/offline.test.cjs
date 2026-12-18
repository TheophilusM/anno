/*
 * Module: Offline cache tests
 * Purpose: the saved copy that lets a year open with no network.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-18
 *
 * Real WebCrypto again, for the same reason as the crypto tests: the point
 * of the cache is that what sits in localStorage is sealed, and a stub would
 * prove nothing about that.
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

function fakeStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    key: (i) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
    _data: data,
  };
}

/* Node ships its own read-only navigator, so this has to be defined over rather than assigned. */
function setNavigator(value) {
  Object.defineProperty(globalThis, "navigator", { value, configurable: true, writable: true });
}

const PREFIX = "anno.drive.sub-1";
const year = (y = 2027, items = []) => ({ year: y, items, updatedAt: "2026-12-18T00:00:00.000Z" });

let offline_;

beforeEach(() => {
  const idb = fakeIndexedDb();
  globalThis.indexedDB = idb;
  globalThis.window = { crypto: globalThis.crypto, indexedDB: idb };
  globalThis.localStorage = fakeStorage();
  setNavigator({ onLine: true });
  offline_ = load("lib/offline");
});

test("a cached year comes back the way it went in", async () => {
  await offline_.cacheYear(PREFIX, year(2027, [{ id: "a", title: "Cape Town" }]), "file:7");
  const back = await offline_.cachedYear(PREFIX, 2027);
  assert.equal(back.version, "file:7");
  assert.equal(back.plan.items[0].title, "Cape Town");
});

test("signing out while the device key is busy cannot recreate the cache", async () => {
  const writing = offline_.cacheYear(PREFIX, year(2027), "file:7");
  offline_.forgetCache(PREFIX);
  await writing;
  assert.deepEqual(offline_.cachedYears(PREFIX), []);
});

test("what sits in storage is sealed, not the plan in the clear", async () => {
  await offline_.cacheYear(PREFIX, year(2027, [{ id: "a", title: "Cape Town" }]), "file:7");
  const raw = globalThis.localStorage.getItem(`${PREFIX}.2027.cache`);
  assert.ok(!raw.includes("Cape Town"), "a plan must not be readable straight out of localStorage");
  assert.ok(JSON.parse(raw).iv, "a sealed payload carries its iv");
});

test("a year that was never cached is simply absent", async () => {
  assert.equal(await offline_.cachedYear(PREFIX, 2027), null);
});

test("one account's cache is not another's", async () => {
  await offline_.cacheYear(PREFIX, year(2027), "file:7");
  assert.equal(await offline_.cachedYear("anno.drive.sub-2", 2027), null);
});

test("cachedYears lists what is held, in order, and ignores other keys", async () => {
  await offline_.cacheYear(PREFIX, year(2028), "a");
  await offline_.cacheYear(PREFIX, year(2026), "b");
  globalThis.localStorage.setItem(`${PREFIX}.2027.draft`, "{}");
  globalThis.localStorage.setItem(`${PREFIX}.year`, "2027");
  assert.deepEqual(offline_.cachedYears(PREFIX), [2026, 2028]);
});

test("a copy older than a week is dropped rather than opened", async () => {
  const realNow = Date.now;
  Date.now = () => realNow() - (offline_.CACHE_DAYS + 1) * 86_400_000;
  await offline_.cacheYear(PREFIX, year(2027), "file:7");
  Date.now = realNow;
  assert.equal(await offline_.cachedYear(PREFIX, 2027), null);
  assert.equal(globalThis.localStorage.getItem(`${PREFIX}.2027.cache`), null, "a stale copy is cleared out");
});

test("a copy from six days ago is still good", async () => {
  const realNow = Date.now;
  Date.now = () => realNow() - 6 * 86_400_000;
  await offline_.cacheYear(PREFIX, year(2027), "file:7");
  Date.now = realNow;
  assert.ok(await offline_.cachedYear(PREFIX, 2027));
});

test("a tampered copy is refused and thrown away, not half trusted", async () => {
  await offline_.cacheYear(PREFIX, year(2027), "file:7");
  const key = `${PREFIX}.2027.cache`;
  const sealed = JSON.parse(globalThis.localStorage.getItem(key));
  sealed.data = sealed.data.slice(0, -4) + "AAAA";
  globalThis.localStorage.setItem(key, JSON.stringify(sealed));
  assert.equal(await offline_.cachedYear(PREFIX, 2027), null);
  assert.equal(globalThis.localStorage.getItem(key), null, "a copy that will not open must not be left behind");
});

test("a half-written entry does not throw out of opening a year", async () => {
  globalThis.localStorage.setItem(`${PREFIX}.2027.cache`, "{not json");
  assert.equal(await offline_.cachedYear(PREFIX, 2027), null);
});

test("re-caching a year replaces it rather than piling up", async () => {
  await offline_.cacheYear(PREFIX, year(2027, [{ id: "a" }]), "file:7");
  await offline_.cacheYear(PREFIX, year(2027, [{ id: "a" }, { id: "b" }]), "file:8");
  assert.deepEqual(offline_.cachedYears(PREFIX), [2027]);
  const back = await offline_.cachedYear(PREFIX, 2027);
  assert.equal(back.version, "file:8");
  assert.equal(back.plan.items.length, 2);
});

test("forgetCache clears this account's years and leaves its other keys", async () => {
  await offline_.cacheYear(PREFIX, year(2027), "a");
  await offline_.cacheYear(PREFIX, year(2028), "b");
  globalThis.localStorage.setItem(`${PREFIX}.year`, "2027");
  offline_.forgetCache(PREFIX);
  assert.deepEqual(offline_.cachedYears(PREFIX), []);
  assert.equal(globalThis.localStorage.getItem(`${PREFIX}.year`), "2027");
});

test("a storage that refuses to write does not break saving", async () => {
  globalThis.localStorage.setItem = () => {
    throw new Error("QuotaExceededError");
  };
  await offline_.cacheYear(PREFIX, year(2027), "file:7");
});

test("offline follows the browser, and only when it is sure", () => {
  setNavigator({ onLine: false });
  assert.equal(offline_.offline(), true);
  setNavigator({ onLine: true });
  assert.equal(offline_.offline(), false);
  // Unknown is not the same as away: a missing flag must not lock the app into a cache.
  setNavigator({});
  assert.equal(offline_.offline(), false);
});

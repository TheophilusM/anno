/*
 * Module: Vault tests
 * Purpose: where the Gemini key is held, and what keeps one account out of another's.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-19
 *
 * Real WebCrypto, like the crypto tests: the claims worth pinning here are
 * that the key never lands in storage readable, that "locked" is the exact
 * word the assistant branches on, and that signing out of one account cannot
 * hand its key to the next.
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

const KEY = "AIzaSyNotARealKeyAtAll";
let vault_;
let store;

beforeEach(() => {
  const data = new Map();
  store = data;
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
  vault_ = load("lib/vault");
});

test("a device-sealed key goes in and comes back", async () => {
  await vault_.putSecret("sub-1", "gemini", KEY);
  assert.equal(await vault_.getSecret("sub-1", "gemini"), KEY);
});

test("the key is not sitting in storage for anyone to read", async () => {
  await vault_.putSecret("sub-1", "gemini", KEY);
  const raw = store.get("anno.vault.sub-1.gemini");
  assert.ok(!raw.includes(KEY), "the key must not survive in the payload");
  assert.ok(!raw.includes("AIza"), "nor any recognisable part of it");
});

test("a passphrase-sealed key reports itself locked before anyone tries it", async () => {
  await vault_.putSecret("sub-1", "gemini", KEY, "correct horse");
  assert.deepEqual(vault_.secretState("sub-1", "gemini"), { present: true, locked: true });
});

test("a device-sealed key is present but not locked", async () => {
  await vault_.putSecret("sub-1", "gemini", KEY);
  assert.deepEqual(vault_.secretState("sub-1", "gemini"), { present: true, locked: false });
});

test("no key at all is neither present nor locked", () => {
  assert.deepEqual(vault_.secretState("sub-1", "gemini"), { present: false, locked: false });
});

test("opening a sealed key without the passphrase throws exactly 'locked'", async () => {
  await vault_.putSecret("sub-1", "gemini", KEY, "correct horse");
  // The assistant branches on this exact word; a reworded message silently
  // turns the unlock prompt into a generic error banner.
  await assert.rejects(vault_.getSecret("sub-1", "gemini"), (e) => e.message === "locked");
});

test("the right passphrase opens it, the wrong one does not", async () => {
  await vault_.putSecret("sub-1", "gemini", KEY, "correct horse");
  assert.equal(await vault_.getSecret("sub-1", "gemini", "correct horse"), KEY);
  await assert.rejects(vault_.getSecret("sub-1", "gemini", "wrong one"), /does not open it/);
});

test("a missing key reads as null rather than throwing", async () => {
  assert.equal(await vault_.getSecret("sub-1", "gemini"), null);
});

test("one account cannot read another's key", async () => {
  await vault_.putSecret("sub-1", "gemini", KEY);
  assert.equal(await vault_.getSecret("sub-2", "gemini"), null);
  assert.equal(vault_.secretState("sub-2", "gemini").present, false);
});

test("a signed-out browser keeps its own key apart from an account's", async () => {
  await vault_.putSecret(null, "gemini", "guest-key");
  await vault_.putSecret("sub-1", "gemini", KEY);
  assert.equal(await vault_.getSecret(null, "gemini"), "guest-key");
  assert.equal(await vault_.getSecret("sub-1", "gemini"), KEY);
});

test("clearing one account's key leaves the other's alone", async () => {
  await vault_.putSecret("sub-1", "gemini", KEY);
  await vault_.putSecret("sub-2", "gemini", "other-key");
  vault_.clearSecret("sub-1", "gemini");
  assert.equal(await vault_.getSecret("sub-1", "gemini"), null);
  assert.equal(await vault_.getSecret("sub-2", "gemini"), "other-key");
});

test("replacing a key overwrites rather than leaving the old one readable", async () => {
  await vault_.putSecret("sub-1", "gemini", "first-key");
  await vault_.putSecret("sub-1", "gemini", "second-key");
  assert.equal(await vault_.getSecret("sub-1", "gemini"), "second-key");
  assert.equal(store.size, 1, "the old seal must not linger under another key");
});

test("re-sealing with a passphrase switches it from device to locked", async () => {
  await vault_.putSecret("sub-1", "gemini", KEY);
  assert.equal(vault_.secretState("sub-1", "gemini").locked, false);
  await vault_.putSecret("sub-1", "gemini", KEY, "now with a passphrase");
  assert.equal(vault_.secretState("sub-1", "gemini").locked, true);
  await assert.rejects(vault_.getSecret("sub-1", "gemini"), (e) => e.message === "locked");
});

test("an empty passphrase means device-sealed, not sealed with nothing", async () => {
  await vault_.putSecret("sub-1", "gemini", KEY, "");
  assert.equal(vault_.secretState("sub-1", "gemini").locked, false);
  assert.equal(await vault_.getSecret("sub-1", "gemini"), KEY);
});

test("a corrupt entry reads as absent instead of throwing on every render", () => {
  store.set("anno.vault.sub-1.gemini", "{not json");
  assert.deepEqual(vault_.secretState("sub-1", "gemini"), { present: false, locked: false });
});

test("a remembered passphrase lasts the session and is scoped to its account", () => {
  vault_.rememberForSession("sub-1", "gemini", "correct horse");
  assert.equal(vault_.recallFromSession("sub-1", "gemini"), "correct horse");
  assert.equal(vault_.recallFromSession("sub-2", "gemini"), null);
});

test("a remembered passphrase never reaches storage", () => {
  vault_.rememberForSession("sub-1", "gemini", "correct horse");
  const written = [...store.values()].join("|");
  assert.ok(!written.includes("correct horse"), "that would undo the point of having one");
});

test("forgetting one passphrase leaves the others, forgetting all clears them", () => {
  vault_.rememberForSession("sub-1", "gemini", "one");
  vault_.rememberForSession("sub-2", "gemini", "two");
  vault_.forgetForSession("sub-1", "gemini");
  assert.equal(vault_.recallFromSession("sub-1", "gemini"), null);
  assert.equal(vault_.recallFromSession("sub-2", "gemini"), "two");
  vault_.forgetSession();
  assert.equal(vault_.recallFromSession("sub-2", "gemini"), null);
});

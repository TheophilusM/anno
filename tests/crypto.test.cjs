/*
 * Module: Crypto tests
 * Purpose: the sealing that holds the Gemini key and a kept session.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-18
 *
 * These run against the real WebCrypto, not a stub of it, because the point
 * of the module is that AES-GCM fails closed and the device key cannot be
 * read back out. A mock would assert the mock. IndexedDB is the one thing
 * Node has no version of, so it gets the small fake below.
 */
const { test, before, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

/* Enough IndexedDB to hold one key by name. Requests fire on a later tick,
 * the way the real one does, so the module's callbacks are exercised. */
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
    _data: data,
  };
}

let crypto_;

beforeEach(() => {
  const idb = fakeIndexedDb();
  globalThis.indexedDB = idb;
  globalThis.window = { crypto: globalThis.crypto, indexedDB: idb };
  crypto_ = load("lib/crypto");
  crypto_._idb = idb;
});

test("a passphrase seals and opens its own secret", async () => {
  const sealed = await crypto_.seal("AIza-not-a-real-key", "correct horse");
  assert.equal(sealed.by, "pass");
  assert.ok(sealed.salt, "a passphrase seal has to carry its salt");
  assert.ok(!JSON.stringify(sealed).includes("AIza"), "the plaintext must not survive in the payload");
  assert.equal(await crypto_.open(sealed, "correct horse"), "AIza-not-a-real-key");
});

test("the wrong passphrase is refused, and says so without guessing", async () => {
  const sealed = await crypto_.seal("secret", "right one");
  await assert.rejects(crypto_.open(sealed, "wrong one"), /does not open it/);
});

test("a tampered payload fails exactly like a wrong passphrase", async () => {
  const sealed = await crypto_.seal("secret", "pass");
  // Flip the last byte of the ciphertext. AES-GCM must not return plaintext.
  const bytes = Buffer.from(sealed.data, "base64");
  bytes[bytes.length - 1] ^= 0xff;
  const bent = { ...sealed, data: bytes.toString("base64") };
  await assert.rejects(crypto_.open(bent, "pass"), /does not open it/,
    "a bent payload must fail closed, and must not say which part was wrong");
});

test("a passphrase secret will not open without one", async () => {
  const sealed = await crypto_.seal("secret", "pass");
  await assert.rejects(crypto_.open(sealed), /locked|cannot be opened|does not open/);
});

test("a passphrase secret missing its salt is refused rather than guessed at", async () => {
  const sealed = await crypto_.seal("secret", "pass");
  delete sealed.salt;
  await assert.rejects(crypto_.open(sealed, "pass"), /missing its salt/);
});

test("sealing the same text twice gives different bytes", async () => {
  const a = await crypto_.seal("same", "pass");
  const b = await crypto_.seal("same", "pass");
  assert.notEqual(a.iv, b.iv, "a reused IV would leak that two secrets match");
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.data, b.data);
});

test("the device key seals and opens with no passphrase", async () => {
  const sealed = await crypto_.seal("device secret");
  assert.equal(sealed.by, "device");
  assert.equal(sealed.salt, undefined, "a device seal derives nothing, so it carries no salt");
  assert.equal(await crypto_.open(sealed), "device secret");
});

test("the device key is made once and reused", async () => {
  await crypto_.seal("one");
  const first = [...crypto_._idb._data.values()][0];
  await crypto_.seal("two");
  assert.equal(crypto_._idb._data.size, 1, "a second key would orphan whatever the first one sealed");
  assert.equal([...crypto_._idb._data.values()][0], first);
});

test("the device key cannot be read back out of the browser", async () => {
  await crypto_.seal("one");
  const key = [...crypto_._idb._data.values()][0];
  assert.equal(key.extractable, false,
    "extractable is the whole reason this beats putting bytes in localStorage");
  await assert.rejects(globalThis.crypto.subtle.exportKey("raw", key));
});

test("a secret sealed to the device does not open after the key is forgotten", async () => {
  const sealed = await crypto_.seal("device secret");
  await crypto_.forgetDevice();
  await assert.rejects(crypto_.open(sealed), /cannot open it/);
});

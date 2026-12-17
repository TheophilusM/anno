/*
 * Module: Kept session tests
 * Purpose: check that staying signed in is opt-in and refuses a token that is
 *          not this account's or not still valid.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-18
 */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

function storage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}

/* The real seal is AES-GCM over a non-extractable key; here it only has to
 * round trip, because what is under test is which tokens get accepted. */
const crypto = {
  "./crypto": {
    cryptoAvailable: () => true,
    seal: async (plain) => ({ box: plain }),
    open: async (sealed) => sealed.box,
  },
};

const KEPT = "anno.keptSession";
const ACCOUNT = { sub: "me", email: "me@example.com", name: "Me" };
let auth;

beforeEach(() => {
  Object.defineProperty(globalThis, "localStorage", { value: storage(), configurable: true });
  Object.defineProperty(globalThis, "sessionStorage", { value: storage(), configurable: true });
  localStorage.setItem("anno.account", JSON.stringify(ACCOUNT));
  auth = load("lib/google-auth", crypto);
});

function keep(state) {
  sessionStorage.setItem(KEPT, JSON.stringify({ box: JSON.stringify(state) }));
}

const live = { token: "t", expiresAt: Date.now() + 600_000, sub: "me" };

test("a session is not kept until it is asked for", async () => {
  assert.equal(auth.keepingSession(), false);
  keep(live);
  assert.equal(await auth.resumeKept(), null);
});

test("a kept session comes back without a popup", async () => {
  auth.setKeepSession(true);
  keep(live);
  const profile = await auth.resumeKept();
  assert.equal(profile.sub, "me");
});

test("a token for another account is refused and dropped", async () => {
  auth.setKeepSession(true);
  keep({ ...live, sub: "someone-else" });
  assert.equal(await auth.resumeKept(), null);
  assert.equal(sessionStorage.getItem(KEPT), null);
});

test("an expired token is refused and dropped", async () => {
  auth.setKeepSession(true);
  keep({ ...live, expiresAt: Date.now() - 1000 });
  assert.equal(await auth.resumeKept(), null);
  assert.equal(sessionStorage.getItem(KEPT), null);
});

test("unticking the box throws the kept token away", async () => {
  auth.setKeepSession(true);
  keep(live);
  auth.setKeepSession(false);
  assert.equal(sessionStorage.getItem(KEPT), null);
  assert.equal(await auth.resumeKept(), null);
});

test("rubbish in session storage signs in normally instead of throwing", async () => {
  auth.setKeepSession(true);
  sessionStorage.setItem(KEPT, "not json");
  assert.equal(await auth.resumeKept(), null);
});

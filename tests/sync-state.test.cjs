/*
 * Module: Sync state tests
 * Purpose: the two rules that decide what a save meant and whether a year
 *          can be left. Both have been wrong in production.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-18
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

class YearConflict extends Error {
  constructor() {
    super("This year was saved somewhere else, so this copy is behind.");
  }
}

const { afterFailure, afterSuccess, mayLeave } = load("lib/sync-state", {
  "./drive": { YearConflict },
});

test("losing to a newer copy is a conflict, not an error", () => {
  const out = afterFailure(new YearConflict());
  assert.equal(out.sync, "conflict");
  assert.equal(out.stale, true, "the year is behind, which is what lets the picker move off it");
  assert.match(out.error, /saved somewhere else/);
});

test("an ordinary failure is an error and does not mark the year behind", () => {
  const out = afterFailure(new Error("offline"));
  assert.equal(out.sync, "error");
  assert.equal(out.stale, false, "a year marked behind would be abandoned instead of retried");
  assert.equal(out.error, "offline");
});

test("something thrown that is not an Error still says something", () => {
  const out = afterFailure("oops");
  assert.equal(out.sync, "error");
  assert.equal(out.error, "Could not save this year.");
});

test("a success clears the error and the behind flag", () => {
  const out = afterSuccess();
  assert.equal(out.sync, "saved");
  assert.equal(out.error, null);
  assert.equal(out.stale, false);
});

test("a saved year can be left", () => {
  assert.deepEqual(mayLeave(true, false), { ok: true, error: null });
});

test("a year that is behind can be left even though it did not save", () => {
  // This is the lockout: refusing here stranded every other year.
  assert.equal(mayLeave(false, true).ok, true);
});

test("a year that simply failed to save holds, and says why", () => {
  const out = mayLeave(false, false);
  assert.equal(out.ok, false);
  assert.match(out.error, /stayed open/);
});

test("a saved year is never held, whatever the stale flag says", () => {
  assert.equal(mayLeave(true, true).ok, true);
});

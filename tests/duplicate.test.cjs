/*
 * Module: Duplicate tests
 * Purpose: what a copied plan inherits, and what it must not.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-18
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

const { copySteps, gapInDays } = load("lib/duplicate");

const plan = (over = {}) => ({
  id: "a", title: "Cape Town", date: "2027-02-27", end: "2027-03-06", checklist: [], ...over,
});
const step = (text, due, done = false) => ({ id: "c" + text, text, due, done });

test("steps come across untouched in text and order", () => {
  const out = copySteps(plan({ checklist: [step("Book flights", null), step("Pack", null)] }), "2028-02-27");
  assert.deepEqual(out.map((t) => t.text), ["Book flights", "Pack"]);
});

test("nothing arrives already ticked", () => {
  const out = copySteps(plan({ checklist: [step("Book flights", null, true)] }), "2028-02-27");
  assert.equal(out[0].done, false, "the original did that work, not the copy");
});

test("a deadline keeps its distance from the plan", () => {
  // Three weeks before the trip stays three weeks before the trip.
  const out = copySteps(plan({ checklist: [step("Book flights", "2027-02-06")] }), "2028-02-27");
  assert.equal(out[0].due, "2028-02-06");
});

test("moving the copy later moves its deadlines with it", () => {
  const out = copySteps(plan({ checklist: [step("Deposit", "2027-02-13")] }), "2027-06-27");
  assert.equal(out[0].due, "2027-06-13", "four months on, and the step moves four months too");
});

test("a step after the plan's own date stays after it, counted in days", () => {
  /* 20 Mar is 21 days after 27 Feb in 2027. 2028 has a 29 Feb in the way, so
   * 21 days later is the 19th: it is the spacing that is kept, not the date
   * on the calendar, which is what "three weeks after" actually means. */
  const out = copySteps(plan({ checklist: [step("Send photos", "2027-03-20")] }), "2028-02-27");
  assert.equal(out[0].due, "2028-03-19");
});

test("a step with no deadline does not acquire one", () => {
  const out = copySteps(plan({ checklist: [step("Pack", null)] }), "2028-02-27");
  assert.equal(out[0].due, null);
});

test("copying onto someday drops the deadlines rather than inventing them", () => {
  const out = copySteps(plan({ checklist: [step("Book flights", "2027-02-06")] }), "");
  assert.equal(out[0].due, null, "there is no date to measure three weeks before");
});

test("an undated original cannot space its steps either", () => {
  const out = copySteps(plan({ date: "", checklist: [step("Book flights", "2027-02-06")] }), "2028-02-27");
  assert.equal(out[0].due, null);
});

test("a plan with no steps copies to no steps", () => {
  assert.deepEqual(copySteps(plan(), "2028-02-27"), []);
});

test("the gap between two dates is counted in whole days", () => {
  assert.equal(gapInDays("2027-02-27", "2027-03-06"), 7);
  assert.equal(gapInDays("2027-03-06", "2027-02-27"), -7);
});

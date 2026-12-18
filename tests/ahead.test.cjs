/*
 * Module: Looking ahead tests
 * Purpose: the next few weeks, counted from what is already recorded.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-19
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { lookingAhead } = load("lib/ahead");

const TODAY = "2027-01-01";

const item = (over) => ({
  id: "a", title: "A plan", kind: "routine", category: "event", repeat: "none",
  budget: 0, spent: 0, weight: "normal",
  checklist: [], links: [], expenses: [], estimates: [], people: [],
  createdAt: TODAY, updatedAt: TODAY, ...over,
});

const year = (items) => ({ year: 2027, items, budgets: [], skipped: [], currency: "USD", updatedAt: TODAY });

test("an empty year has nothing ahead of it", () => {
  const out = lookingAhead(year([]), [], TODAY, 30);
  assert.deepEqual(out.plans, []);
  assert.deepEqual(out.tasks, []);
  assert.equal(out.due, 0);
});

test("a plan inside the window counts and one beyond it does not", () => {
  const out = lookingAhead(year([
    item({ id: "near", date: "2027-01-20" }),
    item({ id: "far", date: "2027-04-01" }),
  ]), [], TODAY, 30);
  assert.deepEqual(out.plans.map((i) => i.id), ["near"]);
});

test("the window can be widened", () => {
  const out = lookingAhead(year([
    item({ id: "near", date: "2027-01-20" }),
    item({ id: "mid", date: "2027-02-20" }),
    item({ id: "far", date: "2027-04-01" }),
  ]), [], TODAY, 60);
  assert.deepEqual(out.plans.map((i) => i.id), ["near", "mid"]);
});

test("a plan already running is still something the window has to hold", () => {
  const out = lookingAhead(year([
    item({ id: "trip", date: "2026-12-28", end: "2027-01-06" }),
  ]), [], TODAY, 30);
  assert.deepEqual(out.plans.map((i) => i.id), ["trip"], "it started before today and has not finished");
});

test("commitments carried in from the year before are included", () => {
  const visiting = [item({ id: "trip", date: "2026-12-29", end: "2027-01-04" })];
  const out = lookingAhead(year([item({ id: "here", date: "2027-01-10" })]), visiting, TODAY, 30);
  assert.deepEqual(out.plans.map((i) => i.id), ["trip", "here"], "in date order, whatever file they are in");
});

test("finished plans and undated intentions are left out", () => {
  const out = lookingAhead(year([
    item({ id: "done", date: "2027-01-10", completedAt: TODAY }),
    item({ id: "someday", date: "" }),
  ]), [], TODAY, 30);
  assert.deepEqual(out.plans, []);
});

test("open deadlines inside the window are listed, ticked ones are not", () => {
  const out = lookingAhead(year([
    item({
      id: "a", date: "2027-02-01", checklist: [
        { id: "t1", text: "Book flights", done: false, due: "2027-01-15" },
        { id: "t2", text: "Already did", done: true, due: "2027-01-16" },
        { id: "t3", text: "Later", done: false, due: "2027-06-01" },
      ],
    }),
  ]), [], TODAY, 30);
  assert.deepEqual(out.tasks.map((t) => t.due), ["2027-01-15"]);
});

test("money counts what is owed, not what the plan is worth", () => {
  const out = lookingAhead(year([
    item({ id: "a", date: "2027-01-20", budget: 1000, spent: 400, setAside: 200 }),
  ]), [], TODAY, 30);
  assert.equal(out.due, 600, "1000 less the 400 already paid");
  assert.equal(out.saved, 200);
  assert.equal(out.shortfall, 400, "what still has to be found");
});

test("a fully funded payment leaves no shortfall", () => {
  const out = lookingAhead(year([
    item({ id: "a", date: "2027-01-20", budget: 1000, setAside: 1000 }),
  ]), [], TODAY, 30);
  assert.equal(out.due, 1000);
  assert.equal(out.shortfall, 0);
});

test("a settled plan owes nothing even inside the window", () => {
  const out = lookingAhead(year([
    item({ id: "a", date: "2027-01-20", budget: 1000, settled: true }),
  ]), [], TODAY, 30);
  assert.equal(out.due, 0);
});

test("a payment due separately from the activity is counted on its own date", () => {
  const out = lookingAhead(year([
    item({ id: "a", date: "2027-06-01", paymentDue: "2027-01-10", budget: 500 }),
  ]), [], TODAY, 30);
  assert.equal(out.due, 500, "the activity is months off but the money is not");
});

/*
 * Module: what-if tests
 * Purpose: check a proposed change reports the year it would leave behind.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-17
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { whatIf, proposed, movedTasks } = load("lib/whatif");

function item(over) {
  return {
    id: over.id, kind: "trip", title: over.id, date: "2027-03-10", end: null, where: null,
    category: "event", weight: "normal", budget: 0, spent: 0, people: [], note: "",
    checklist: [], links: [], remind: "none", createdAt: "2027-01-01", updatedAt: "2027-01-01",
    ...over,
  };
}

function plan(items, budgets) {
  return { schemaVersion: 1, year: 2027, items, budgets: budgets ?? [], updatedAt: "2027-01-01" };
}

test("a trip keeps its length when it moves", () => {
  const trip = item({ id: "trip", date: "2027-03-10", end: "2027-03-17" });
  const next = proposed(trip, "2027-06-01", 0);
  assert.equal(next.date, "2027-06-01");
  assert.equal(next.end, "2027-06-08");
  // A single day stays a single day.
  assert.equal(proposed(item({ id: "one" }), "2027-06-01", 0).end, null);
});

test("moving a plan empties one month and fills another", () => {
  const trip = item({ id: "trip", budget: 1200 });
  const other = item({ id: "other", date: "2027-03-20", budget: 300 });
  const r = whatIf(plan([trip, other]), trip, "2027-06-01", 1200);

  assert.equal(r.moved, true);
  assert.equal(r.costChanged, false);
  assert.equal(r.from.before.count, 2);
  assert.equal(r.from.after.count, 1);
  assert.equal(r.from.before.planned, 1500);
  assert.equal(r.from.after.planned, 300);
  assert.equal(r.to.before.count, 0);
  assert.equal(r.to.after.count, 1);
  assert.equal(r.to.after.planned, 1200);
  // Moving money around the year does not change what the year costs.
  assert.equal(r.yearPlanned.before, 1500);
  assert.equal(r.yearPlanned.after, 1500);
});

test("staying in the month reports one month, not two", () => {
  const trip = item({ id: "trip", budget: 100 });
  const r = whatIf(plan([trip]), trip, "2027-03-20", 250);
  assert.equal(r.from, null);
  assert.equal(r.costChanged, true);
  assert.equal(r.yearPlanned.after, 250);
  assert.equal(r.to.after.planned, 250);
});

test("it names what is already on the day and what else is major that month", () => {
  const trip = item({ id: "trip" });
  const wedding = item({ id: "wedding", date: "2027-06-01" });
  const exam = item({ id: "exam", date: "2027-06-20", weight: "major" });
  const r = whatIf(plan([trip, wedding, exam]), trip, "2027-06-01", 0);

  assert.deepEqual(r.clashes.map((i) => i.id), ["wedding"]);
  assert.deepEqual(r.majors.map((i) => i.id), ["exam"]);
  // The plan being moved is never reported as clashing with itself.
  assert.equal(r.clashes.some((i) => i.id === "trip"), false);
});

test("a trip can overlap a plan that started earlier or starts during the trip", () => {
  const trip = item({ id: "trip", end: "2027-03-17" });
  const long = item({ id: "course", date: "2027-05-30", end: "2027-06-02", weight: "major" });
  const other = item({ id: "exam", date: "2027-06-08" });
  const later = item({ id: "next", date: "2027-06-09" });
  const result = whatIf(plan([trip, long, other, later]), trip, "2027-06-01", 20);
  assert.deepEqual(result.clashes.map((i) => i.id), ["course", "exam"]);
  assert.deepEqual(result.majors.map((i) => i.id), ["course"]);
  assert.equal(result.end, "2027-06-08");
});

test("moving preparation preserves lead time and leaves completed tasks alone", () => {
  const trip = item({ id: "trip", checklist: [{ due: "2027-03-03" }, { due: "2027-02-05", done: true }, {}] });
  const tasks = movedTasks(trip, "2027-06-01");
  assert.deepEqual(tasks.map((c) => c.due), ["2027-05-25", "2027-02-05", undefined]);
  assert.equal(trip.checklist[0].due, "2027-03-03");
});

test("a monthly budget line does not follow the plan out of its month", () => {
  const trip = item({ id: "trip", budget: 400 });
  const march = {
    id: "b1", name: "", month: 3, note: "", createdAt: "", updatedAt: "",
    income: [{ id: "in", label: "Pay", expected: 500, received: 0 }],
    lines: [{ id: "l1", label: "Trip", planned: 0, actual: 0, done: false, itemId: "trip" }],
  };

  const stays = whatIf(plan([trip], [march]), trip, "2027-03-20", 400);
  assert.equal(stays.budgets[0].strandedIn, null);

  const leaves = whatIf(plan([trip], [march]), trip, "2027-06-01", 700);
  assert.equal(leaves.budgets[0].strandedIn, 3);
  // The line reports the item's figures, so raising the budget raises the line.
  assert.equal(leaves.budgets[0].plannedBefore, 400);
  assert.equal(leaves.budgets[0].plannedAfter, 700);
  assert.equal(leaves.budgets[0].headroomAfter, -200);
});

const { compareFunding } = load("lib/whatif");
const today = "2026-12-17";
const pay = { first: today, frequency: "monthly", anchor: today };

test("Cape Town in June spreads the same balance over seven paydays instead of three", () => {
  const p = load("lib/seed").seedYear(2027);
  const trip = p.items.find(i => i.title.includes("Cape Town"));
  const original = JSON.stringify(p);
  const r = compareFunding(p, [], trip, "2027-06-27", trip.budget, today, pay, 2027);
  assert.deepEqual([r.before.count, r.after.count], [3, 7]);
  assert.deepEqual([r.before.next, r.after.next, r.change], [78334, 33572, -44762]);
  assert.deepEqual([r.before.combined, r.after.combined], [359223, 314461]);
  assert.equal(JSON.stringify(p), original);
});

test("a fixed deadline, set-aside funds, other years and currency filtering match Forecast", () => {
  const trip = item({ id: "trip", budget: 600, spent: 100, setAside: 200, paymentDue: "2027-01-17" });
  const next = { ...plan([item({ id: "trip", date: "2028-02-01", paymentDue: "2027-01-01", budget: 20 })]), year: 2028 };
  const foreign = { ...next, year: 2029, currency: "ZAR" };
  const r = compareFunding(plan([trip]), [next, foreign], trip, "2027-06-01", 700, today, pay, 2027);
  assert.equal(r.after.due, trip.paymentDue);
  assert.deepEqual([r.before.count, r.after.count, r.after.excluded], [2, 2, 1]);
  assert.deepEqual([r.before.combined, r.after.combined], [17000, 22000]);
  trip.paymentDue = "2028-01-01";
  const later = compareFunding(plan([trip]), [], trip, "2027-06-01", 700, today, pay, 2027);
  assert.ok(later.after.outside && later.after.next > 0);
  assert.equal(later.after.combined, 0);
});

test("a move ahead of payday cannot disguise a new immediate bill as a saving", () => {
  const trip = item({ id: "trip", budget: 500 });
  const schedule = { ...pay, first: "2027-01-17" };
  const r = compareFunding(plan([trip]), [], trip, "2027-01-01", 500, today, schedule, 2027);
  assert.equal(r.immediateChange, 50000);
  assert.equal(r.after.now, 50000);
  assert.equal(r.after.next, 0);
  trip.settled = true;
  assert.equal(compareFunding(plan([trip]), [], trip, "2027-01-01", 700, today, schedule, 2027).after.needed, 0);
});

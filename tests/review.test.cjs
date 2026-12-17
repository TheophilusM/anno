/*
 * Module: review tests
 * Purpose: check the year reads back as planned against happened.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-17
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { review, outcomeOf } = load("lib/review");

function item(over) {
  return {
    id: over.id, kind: "celebration", title: over.id, date: "2027-03-10", end: null, where: null,
    category: "event", weight: "normal", budget: 0, spent: 0, people: [], note: "",
    checklist: [], links: [], remind: "none", createdAt: "2027-01-01", updatedAt: "2027-01-01",
    ...over,
  };
}

function plan(items) {
  return { schemaVersion: 1, year: 2027, items, budgets: [], updatedAt: "2027-01-01" };
}

test("a birthday that passed is not a failure, an unpaid bill is", () => {
  const birthday = item({ id: "birthday" });
  const bill = item({ id: "bill", category: "task" });
  const prepared = item({ id: "prepared", checklist: [{ id: "c", text: "book it", done: false }] });

  assert.equal(outcomeOf(birthday, "2027-06-01"), "passed");
  assert.equal(outcomeOf(bill, "2027-06-01"), "missed");
  // An event nobody has to act on still counts as missed while a task is open.
  assert.equal(outcomeOf(prepared, "2027-06-01"), "missed");
  assert.equal(outcomeOf(bill, "2027-01-01"), "ahead");

  bill.completedAt = "2027-03-09";
  assert.equal(outcomeOf(bill, "2027-06-01"), "done");
});

test("the review uses local days and a fresh repeat has no previous move", () => {
  const done = item({ id: "job", completedAt: new Date(2027, 2, 11, 0, 1).toISOString(),
    movedFrom: "2027-02-10", repeat: "yearly" });
  const { copyFor } = load("lib/repeat");
  assert.equal(review(plan([done]), "2027-03-12").late, 1);
  assert.equal(copyFor(done, "2028-03-10").movedFrom, undefined);
});

test("finishing after the day it was due counts as late, not missed", () => {
  const early = item({ id: "early", completedAt: "2027-03-01T08:00:00.000Z" });
  const overdue = item({ id: "overdue", completedAt: "2027-04-02T08:00:00.000Z" });
  const r = review(plan([early, overdue]), "2027-12-31");

  assert.equal(r.done, 2);
  assert.equal(r.missed, 0);
  assert.equal(r.onTime, 1);
  assert.equal(r.late, 1);
});

test("a plan that moved is reported against where it started", () => {
  const pushed = item({ id: "pushed", date: "2027-06-10", movedFrom: "2027-03-10" });
  const nudged = item({ id: "nudged", date: "2027-03-09", movedFrom: "2027-03-10" });
  const held = item({ id: "held" });
  const r = review(plan([pushed, nudged, held]), "2027-12-31");

  assert.equal(r.slips.length, 2);
  // Furthest first, whichever direction it went.
  assert.equal(r.slips[0].item.id, "pushed");
  assert.equal(r.slips[0].days, 92);
  assert.equal(r.slips[1].days, -1);
});

test("undated plans are counted but never judged against a date", () => {
  const dated = item({ id: "dated", budget: 100, spent: 150 });
  const idea = item({ id: "idea", date: "", budget: 40, spent: 10 });
  const r = review(plan([dated, idea]), "2027-12-31");

  assert.equal(r.total, 1);
  assert.equal(r.someday, 1);
  assert.equal(r.missed, 0);
  // Money counts everything: a cost carried is real with or without a day.
  assert.equal(r.planned, 140);
  assert.equal(r.spent, 160);
  assert.equal(r.months[2].planned, 100);
  assert.equal(r.months.reduce((s, m) => s + m.planned, 0), 100);
});

test("the year is still running until it is over", () => {
  assert.equal(review(plan([]), "2027-07-01").running, true);
  assert.equal(review(plan([]), "2028-01-01").running, false);
});

test("the sample preview reports unpaid commitments instead of savings", () => {
  const r = review(load("lib/seed").seedYear(2027), "2026-12-17");
  assert.ok(r.upcoming);
  assert.equal(r.outstanding, 9250);
  assert.equal(r.toFund, 9250);
  assert.equal(r.savings, 0);
});

test("settlement, savings, money set aside and overruns stay separate down to cents", () => {
  const p = plan([
    item({ id: "trip", budget: 120.25, spent: 20, completedAt: "2027-03-10", setAside: 30.15 }),
    item({ id: "bill", budget: 80, spent: 70.15, settled: true }),
    item({ id: "idea", date: "", budget: 10, spent: 13.33 }),
    item({ id: "paid", budget: 25, spent: 25 }),
  ]);
  for (const today of ["2027-07-01", "2028-01-01"]) {
    const r = review(p, today);
    assert.equal(r.upcoming, false);
    assert.equal(r.spent, 128.48);
    assert.equal(r.outstanding, 100.25);
    assert.equal(r.toFund, 70.1);
    assert.equal(r.settledSpend, 108.48);
    assert.equal(r.savings, 9.85);
    assert.equal(r.overspend, 3.33);
  }
});

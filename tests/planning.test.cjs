/*
 * Module: planning tests
 * Purpose: protect repeat rules, task deadlines and the figures on Money.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { seedYear } = load("lib/seed");
const { itemStatus, money } = load("lib/format");
const { detachItem, lineFromItem, newBudget, newLine, offerable, resolveLine, totals } = load("lib/budget");
const {
  datesIn, missingIn, expandMonthly, skipOccurrence, skipKey, updateSeries,
  updateOccurrence, copyFor, endSeries, reconcileSeries,
} = load("lib/repeat");

const [fees] = seedYear(2027).items;
const rent = { ...fees, title: "Rent", budget: 500, date: "2027-01-31", repeat: "monthly" };

test("monthly rent fills the first year once, including shorter months", () => {
  const items = expandMonthly([rent]);
  assert.equal(items.length, 12);
  assert.equal(items.reduce((sum, i) => sum + i.budget, 0), 6000);
  assert.equal(items[1].date, "2027-02-28");
  assert.equal(items[2].date, "2027-03-31");
  assert.equal(expandMonthly(items), items);
  const next = missingIn(2028, [], items);
  assert.equal(next.length, 12);
  assert.equal(next[1].date, "2028-02-29");
  assert.deepEqual(missingIn(2028, next, items), []);
});

test("a month can move or be skipped without growing back", () => {
  const rows = expandMonthly([rent]);
  rows[2] = updateOccurrence(rows[2], { date: "2027-03-24" });
  const items = expandMonthly(skipOccurrence(rows, rows[11].id));
  assert.equal(items.length, 11);
  assert.equal(items[2].date, "2027-03-24");
  const birthday = { ...fees, repeat: "yearly", date: "2028-02-29" };
  const [next] = missingIn(2029, [], [birthday]);
  assert.equal(next.date, "2029-02-28");
  assert.deepEqual(missingIn(2029, [], [birthday], [skipKey(next)]), []);
  assert.deepEqual(datesIn(next, 2032), ["2032-02-29"]);
});

test("copies preserve duration and lead time but start unpaid and unconnected", () => {
  const copy = copyFor({
    ...rent, end: "2027-02-02", spent: 80, expenses: [{ label: "Deposit", amount: 80 }],
    completedAt: "2027-01-31", checklist: [{ text: "Confirm", done: true, due: "2027-01-28" }],
    sourceEventId: "source", sourceCalendarId: "input", calendarEventId: "event", sharedEventId: "share",
  }, "2027-02-28");
  assert.equal(copy.end, "2027-03-02");
  assert.equal(copy.checklist[0].due, "2027-02-25");
  assert.equal(copy.checklist[0].done, false);
  assert.equal(copy.spent, 0);
  assert.deepEqual(copy.expenses, []);
  assert.equal(copy.completedAt, null);
  for (const key of ["sourceEventId", "sourceCalendarId", "calendarEventId", "sharedEventId"]) {
    assert.equal(copy[key], undefined);
  }
});

test("only this one and this and later have different effects across New Year", () => {
  const items = expandMonthly([rent]);
  const changed = updateSeries(items, items[5].id, { budget: 600, spent: 350 });
  assert.equal(changed[4].budget, 500);
  assert.equal(changed[5].spent, 350);
  assert.equal(changed[6].spent, 0);
  assert.equal(changed[11].budget, 600);
  changed[11] = updateOccurrence(changed[11], { title: "December special", budget: 450 });
  const [next] = missingIn(2028, [], changed);
  assert.equal(next.title, "Rent");
  assert.equal(next.budget, 600);
});

test("ending a series drops untouched copies but keeps payments and linked plans", () => {
  const items = expandMonthly([rent]);
  const later = missingIn(2028, [], items);
  items[5].spent = 80;
  const ended = endSeries(items, items[2].id, new Set([items[7].id]));
  assert.equal(ended.length, 5);
  assert.equal(ended[3].spent, 80);
  assert.equal(ended[4].id, items[7].id);
  assert.equal(expandMonthly(ended), ended);
  assert.deepEqual(missingIn(2028, [], ended), []);
  later[3].spent = 40;
  const kept = reconcileSeries(later, ended);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].spent, 40);
  assert.equal(kept[0].repeat, "none");
});

test("an edit carries into a previously opened year without losing an exception", () => {
  const items = expandMonthly([rent]);
  const earlier = updateSeries(items, items[2].id, { budget: 550, date: "2027-03-28" });
  const later = missingIn(2028, [], items);
  later[2] = updateOccurrence(later[2], { budget: 100 });
  const revised = reconcileSeries(later, earlier);
  assert.equal(revised[0].budget, 550);
  assert.equal(revised[0].date, "2028-01-28");
  assert.equal(revised[2].budget, 100);
  assert.equal(reconcileSeries(revised, earlier), revised);
});

test("an expired date is never proof of completion", () => {
  const today = new Date(2027, 0, 10);
  assert.equal(itemStatus(fees, today), "Overdue");
  assert.equal(itemStatus({ ...fees, completedAt: "2027-01-09" }, today), "Done");
  assert.equal(itemStatus({ ...fees, category: "event", checklist: [] }, today), "Past");
  assert.equal(itemStatus({ ...rent, checklist: [{ done: false, due: "2027-01-09" }] }, today), "Overdue");
  assert.equal(itemStatus({ ...rent, checklist: [{ done: true }] }, today), "Ready");
});

test("settlement is independent of checklists and keeps the figures on deletion", () => {
  const line = lineFromItem(fees);
  const visited = { ...fees, title: "Term one", spent: 75, checklist: [{ done: true }] };
  const budget = { ...newBudget(1, 2027), lines: [line] };
  assert.equal(totals(budget, [visited]).outstanding, 1);
  assert.equal(resolveLine({ ...line, done: true }, [fees]).done, true);
  const detached = detachItem(budget, visited);
  assert.equal(detached.lines[0].label, visited.title);
  assert.equal(detached.lines[0].itemId, undefined);
  assert.deepEqual(totals(detached, []), totals(budget, [visited]));
});

test("zero budgets with spending appear in the right month and cents add up", () => {
  const cost = { ...fees, budget: 0, spent: 0.3 };
  assert.deepEqual(offerable(newBudget(1, 2027), [cost], 2027), [cost]);
  assert.deepEqual(offerable(newBudget(2, 2027), [cost], 2027), []);
  const budget = { ...newBudget(1, 2027), lines: [newLine("One", 0.1), newLine("Two", 0.2)] };
  assert.equal(totals(budget, []).planned, 0.3);
  assert.equal(money(0, true), "$0");
});

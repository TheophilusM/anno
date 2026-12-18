/*
 * Module: year view tests
 * Purpose: check availability, costs and deadlines against the worked year.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { acrossYears, monthsOf, planCosts, upcoming, nextTasks, someday } = load("lib/year-view");
const { seedYear } = load("lib/seed");

test("filtered monthly costs agree with Money and the year, including spending", () => {
  const { items } = seedYear(2027);
  const { offerable } = load("lib/budget");
  const months = monthsOf(2027, items);
  const totals = months.map(({ active, key, budget }, index) => {
    const costs = planCosts(active, key);
    assert.equal(costs.budget, budget);
    assert.deepEqual(costs, planCosts(offerable({ month: index + 1, lines: [] }, items, 2027)));
    return costs;
  });
  assert.deepEqual(totals[2], { budget: 0, spent: 0 });
  assert.equal(totals.reduce((sum, t) => sum + t.budget, 0), 11800);
  assert.equal(totals.reduce((sum, t) => sum + t.spent, 0), 2550);
});

test("January excludes December carryovers and undated plans from both figures", () => {
  const trip = seedYear(2027).items.find(i => i.kind === "trip");
  const items = [{ ...trip, date: "2026-12-30", end: "2027-01-02" }, { ...trip, date: "" },
    { ...trip, date: "2027-01-01", budget: 10.13, spent: 0.12 }];
  assert.deepEqual(planCosts(items, "2027-01"), { budget: 10.13, spent: 0.12 });
});

test("March and June are occupied without charging twice", () => {
  const months = monthsOf(2027, seedYear(2027).items);
  assert.equal(months[2].continuing, 2);
  assert.equal(months[2].budget, 0);
  assert.equal(months[5].continuing, 1);
  assert.equal(months[8].active.length, 0);
  assert.equal(months.reduce((s, m) => s + m.budget, 0), 11800);
});

test("upcoming includes ongoing plans but excludes finished dates and explicit completions", () => {
  const { items } = seedYear(2027);
  const next = upcoming(items, "2027-03-06");
  assert.equal(next.some(i => i.kind === "money" && i.date < "2027-03-06"), false);
  assert.equal(next.filter(i => i.kind === "trip").length, 2);
  assert.equal(upcoming(items, "2027-03-07").filter(i => i.kind === "trip").length, 1);
  assert.equal(upcoming(items, "2027-12-31").length, 0);
  const first = next[0];
  first.completedAt = "2027-03-05";
  assert.ok(!upcoming(items, "2027-03-06").includes(first));
});

test("preparation has its own deadline", () => {
  const { items } = seedYear(2027);
  const trip = items.find(i => i.kind === "trip");
  const task = trip.checklist.find(c => !c.done);
  task.due = "2027-01-02";
  assert.equal(nextTasks(items)[0].task, task);
  task.done = true;
  assert.equal(nextTasks(items)[0].item.title, "School fees, term one");
});

test("a deadline appears in its own month without moving or charging the plan", () => {
  const trip = seedYear(2027).items.find((i) => i.kind === "trip");
  const january = monthsOf(2027, [trip])[0];
  assert.equal(january.active.length, 0);
  assert.equal(january.budget, 0);
  assert.equal(january.preparation[0].task.text, "Choose accommodation");
  january.preparation[0].task.done = true;
  assert.equal(monthsOf(2027, [trip])[0].preparation.length, 0);
  trip.completedAt = "2027-01-21";
  assert.equal(monthsOf(2027, [trip])[1].preparation.length, 0);
});

test("a plan with no date stays out of the months and off the deadlines", () => {
  const { items } = seedYear(2027);
  const idea = { ...items[0], id: "someday_1", title: "Repaint the kitchen", date: "", end: null,
    budget: 0, completedAt: null, checklist: [{ id: "c1", text: "Pick a colour", done: false }] };
  const all = [...items, idea];

  const months = monthsOf(2027, all);
  assert.equal(months.some(m => m.active.includes(idea)), false);
  assert.equal(months.reduce((s, m) => s + m.budget, 0), 11800);
  assert.equal(upcoming(all, "2027-01-01").includes(idea), false);
  assert.deepEqual(someday(all), [idea]);

  // Its task is listed, but last, and never as the most overdue thing you own.
  const tasks = nextTasks(all);
  const mine = tasks.find(t => t.item.id === "someday_1");
  assert.equal(mine.someday, true);
  assert.equal(tasks[tasks.length - 1], mine);
  assert.equal(tasks.filter(t => !t.someday && t.due < "2027-01-01").length, 0);
});

test("payment months link back across years without moving the budget or treating savings as paid", () => {
  const fees = { ...seedYear(2027).items[0], date: "2027-01-09", paymentDue: "2026-12-20",
    budget: 1600, spent: 0, setAside: 400, completedAt: "2027-01-10", checklist: [] };
  const sources = () => acrossYears(2026, [{ year: 2027, items: [fees] }]);
  assert.equal(sources().get(fees), 2027);
  const dec = monthsOf(2026, [...sources().keys()])[11];
  assert.deepEqual(dec.payments, [fees]);
  assert.equal(dec.active.length + dec.preparation.length + dec.budget, 0);
  const jan = monthsOf(2027, [fees])[0];
  assert.equal(jan.budget, 1600);
  assert.equal(jan.payments.length, 0);
  fees.settled = true;
  assert.equal(sources().size, 0);
  fees.settled = false;
  fees.spent = 1600;
  assert.equal(sources().size, 0);
});

test("payments default to the activity date and include dated bills on undated plans", () => {
  const bill = { date: "", paymentDue: "2027-02-02", budget: 10, spent: 1, checklist: [] };
  const trip = { ...bill, paymentDue: null, date: "2027-02-10" };
  assert.deepEqual(monthsOf(2027, [trip, bill])[1].payments, [bill, trip]);
});

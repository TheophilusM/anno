/*
 * Module: year view tests
 * Purpose: check availability, costs and deadlines against the worked year.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { acrossYears, monthEntries, monthsOf, planCosts, upcoming, nextTasks, someday } = load("lib/year-view");
const { seedYear } = load("lib/seed");

test("January shows February's preparation without pulling in its spending or payment", () => {
  const year = seedYear(2027);
  const trip = year.items.find(i => i.kind === "trip");
  const january = monthEntries(year, [], 0);
  assert.equal(january.items.length, 4);
  const row = january.entries.get(trip);
  assert.equal(row.activity, null);
  assert.equal(row.payment, null);
  assert.deepEqual(row.tasks, [{ due: "2027-01-25", text: "Choose accommodation" }]);
  assert.equal(planCosts(january.items, january.key).budget, 1900);
  const february = monthEntries(year, [], 1);
  assert.equal(february.items.filter(i => i === trip).length, 1);
  assert.equal(february.entries.get(trip).activity, "Starts");
  assert.equal(february.entries.get(trip).payment, "2027-02-27");
  assert.equal(february.entries.get(trip).tasks.length, 1);
  assert.equal(monthEntries(year, [], 2).entries.get(trip).activity, "Ongoing");
});

test("a month keeps each original year and currency even when plan ids match", () => {
  const { exportText } = load("lib/item-json");
  const sample = seedYear(2027).items[0];
  const local = { ...sample, date: "2027-01-05", checklist: [] };
  const prior = { ...local, date: "2026-12-28", end: "2027-01-03", settled: true };
  const next = { ...local, date: "2028-01-04", paymentDue: "2027-01-29", checklist: [
    { text: "Book", due: "2027-01-08", done: false },
    { text: "Call", due: "2027-01-04", done: false },
    { text: "Paid", due: "2027-01-01", done: true },
  ] };
  const plan = { year: 2027, items: [local] };
  const others = [{ year: 2026, items: [prior], currency: "EUR" }, { year: 2028, items: [next], currency: "ZAR" }];
  const { items, entries, key } = monthEntries(plan, others, 0);
  assert.deepEqual(items, [prior, next, local]);
  assert.equal(entries.get(prior).source, 2026);
  assert.equal(entries.get(next).source, 2028);
  assert.deepEqual(entries.get(next).tasks.map(t => t.text), ["Call", "Book"]);
  assert.equal(entries.get(next).payment, "2027-01-29");
  assert.deepEqual(planCosts(items, key), planCosts([local]));
  assert.deepEqual(JSON.parse(exportText(items, "USD", entries)).map(i => i.currency), ["EUR", "ZAR", "USD"]);
  next.completedAt = "2027-01-13";
  assert.equal(monthEntries(plan, others, 0).entries.get(next).tasks.length, 0);
  next.settled = true;
  assert.equal(monthEntries(plan, others, 0).entries.has(next), false);
});

test("deadlines are visible in a month with no active plans", () => {
  const bill = { date: "", paymentDue: "2027-06-04", budget: 40, spent: 0, checklist: [] };
  const june = monthEntries({ year: 2027, items: [bill] }, [], 5);
  assert.deepEqual(june.items, [bill]);
  assert.equal(june.entries.get(bill).payment, bill.paymentDue);
  assert.equal(planCosts(june.items, june.key).budget, 0);
});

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

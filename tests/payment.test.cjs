const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { forecast } = load("lib/forecast");
const { unpaid } = load("lib/payment");
const { agenda } = load("lib/agenda");
const { copyFor } = load("lib/repeat");
const { seedYear } = load("lib/seed");
const { hydrate } = load("lib/types");
const { parseImport, toExport } = load("lib/item-json");
const { resolveLine } = load("lib/budget");
const trip = {
  ...seedYear(2026).items[0], date: "2026-12-01", paymentDue: "2027-01-08",
  budget: 300.03, spent: 100.01, completedAt: "2026-12-03T12:00:00Z",
};
const run = (item, through) => forecast([{ year: 2026, items: [item] }], "USD", "2026-12-31", "2027-01-01", "weekly", through);
const alerts = (item) => agenda([item], ["payments", "tasks"], "2027-01-01", "2027-01-31");

test("finishing a trip keeps its January payment due and suppresses activity reminders", () => {
  assert.equal(run(trip, 2026).total, 0);
  assert.equal(run(trip, 2027).total, 20002);
  assert.deepEqual(run(trip).paydays.map((p) => p.cents), [10001, 10001]);
  assert.deepEqual(alerts(trip).map((a) => a.date), ["2027-01-07"]);
  assert.equal(unpaid({ ...trip, spent: trip.budget }), 0);
});

test("settlement leaves spending alone, follows a linked line and never repeats", () => {
  const paid = { ...trip, settled: true };
  assert.equal(run(paid).total, 0);
  assert.equal(alerts(paid).length, 0);
  const line = { itemId: trip.id, done: false };
  assert.equal(resolveLine(line, [paid]).done, true);
  assert.equal(resolveLine(line, [paid]).actual, 100.01);
  const copy = copyFor(paid, "2027-12-01");
  assert.equal(unpaid(copy), 30003);
  assert.equal(copy.paymentDue, "2028-01-08");
  const legacy = hydrate({ items: [trip], budgets: [{ lines: [{ ...line, done: true }] }] });
  assert.equal(legacy.items[0].settled, true);
  assert.equal(unpaid({ ...legacy.items[0], settled: false }), 20002);
});

test("payment terms survive JSON and reject invalid dates and flags", () => {
  const parse = (patch) => parseImport(JSON.stringify({ ...toExport(trip), ...patch }));
  assert.equal(parse({ settled: true }).ok, true);
  assert.equal(parse({ paymentDue: "2027-02-29" }).ok, false);
  assert.equal(parse({ settled: "false" }).ok, false);
});

test("reserved money reduces the forecast, not the amount owed or the payment alert", () => {
  const { funding, recordExpense, reverseExpense } = load("lib/payment");
  const plan = { ...trip, setAside: 125.01 };
  assert.equal(run(plan).total, 7501);
  assert.equal(unpaid(plan), 20002);
  const paid = { ...plan, ...recordExpense(plan, { id: "p", label: "Deposit", amount: 100 }, true) };
  assert.equal(paid.setAside, 25.01);
  assert.equal(run(paid).total, 7501);
  const reversed = { ...paid, ...reverseExpense(paid, paid.expenses.at(-1)) };
  assert.equal(reversed.spent, trip.spent);
  assert.equal(reversed.setAside, plan.setAside);
  const funded = { ...trip, setAside: 200.02 };
  assert.equal(funding(funded).percent, 100);
  assert.equal(run(funded).total, 0);
  assert.equal(run(funded).paydays.length, 0);
  assert.equal(alerts(funded).length, 1);
  assert.equal(copyFor(funded, "2027-12-01").setAside, 0);
});

test("use savings only when selected and never take more than is reserved", () => {
  const { recordExpense } = load("lib/payment");
  const plan = { ...trip, setAside: 5 };
  const entry = { id: "p", label: "Last payment", amount: 10.21 };
  assert.equal(recordExpense(plan, entry, false).setAside, 5);
  const payment = recordExpense(plan, entry, true);
  assert.equal(payment.setAside, 0);
  assert.equal(payment.expenses.at(-1).fromSavings, 5);
  const parse = (patch) => parseImport(JSON.stringify({ ...toExport(plan), ...patch }));
  assert.equal(parse({ setAside: -1 }).ok, false);
  assert.equal(parse({ expenses: [{ ...entry, fromSavings: 20 }] }).ok, false);
  assert.equal(parse(payment).ok, true);
});

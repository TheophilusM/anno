/*
 * Module: backup tests
 * Purpose: verify a complete export and the checks before replacement.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-17
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { parseBackup } = load("lib/backup");
const { seedYear } = load("lib/seed");
const { emptyYear } = load("lib/types");
const { newBudget, lineFromItem, newIncome } = load("lib/budget");
const { yearExportText } = load("lib/item-json");
const empty = emptyYear(2027);
const read = (file, before = empty) => parseBackup(yearExportText(file), before);

function example() {
  const file = seedYear(2027);
  file.currency = "ZWG";
  file.skipped = ["test|2027-02"];
  const fees = file.items[0];
  fees.calendarEventId = "foreign";
  fees.shareHides = ["money"];
  fees.spent = 50;
  fees.setAside = 124.05;
  fees.paymentDue = "2026-12-30";
  fees.settled = false;
  fees.estimates = [{ id: "quote", label: "Uniforms", amount: 300 }];
  fees.expenses = [{ id: "paid", label: "Deposit", amount: 50, fromSavings: 20 }];
  fees.movedFrom = "2027-01-03";
  fees.checklist[0].due = "2027-01-04";
  file.budgets = [{ ...newBudget(1, 2027), income: [newIncome("Pay", 200)], lines: [lineFromItem(fees)] }];
  return file;
}

test("a full backup keeps plans, budget links, tasks, expenses and preferences", () => {
  const source = example();
  const restored = read(source);
  assert.equal(restored.items.length, source.items.length);
  assert.deepEqual(restored.budgets, source.budgets);
  assert.equal(restored.currency, "ZWG");
  assert.deepEqual(restored.skipped, source.skipped);
  const fees = restored.items[0];
  assert.equal(fees.movedFrom, "2027-01-03");
  assert.deepEqual(fees.shareHides, ["money"]);
  assert.equal(fees.expenses[0].amount, 50);
  assert.equal(fees.expenses[0].fromSavings, 20);
  assert.equal(fees.setAside, 124.05);
  assert.equal(fees.paymentDue, "2026-12-30");
  assert.equal(fees.settled, false);
  assert.deepEqual(fees.estimates, source.items[0].estimates);
  assert.equal(fees.checklist[0].due, "2027-01-04");
  assert.equal(fees.calendarEventId, undefined);
  assert.equal(read(empty).items.length, 0);
});

test("current calendar links survive a restore and cannot silently disappear", () => {
  const file = example();
  const current = structuredClone(file);
  current.items[0].calendarEventId = "local";
  assert.equal(read(file, current).items[0].calendarEventId, "local");
  assert.throws(() => read(empty, current), /published/);
});

test("invalid backups cannot replace the year", () => {
  assert.throws(() => read(emptyYear(2028)), /2028/);
  for (const change of [
    (file) => file.items.push(file.items[0]),
    (file) => file.items[0].date = "2027-02-30",
    (file) => file.budgets[0].lines[0].itemId = "missing",
    (file) => file.budgets[0].income[0].expected = "100",
    (file) => file.budgets[0].month = 13,
    (file) => file.currency = "fake",
  ]) {
    const file = example();
    change(file);
    assert.throws(() => read(file));
  }
});

test("device transfer preserves links, keeps Drive changes and can be retried", () => {
  const { previewDeviceCopy } = load("lib/device-copy");
  const source = example();
  const raw = JSON.stringify(source);
  const first = previewDeviceCopy(raw, empty);
  assert.equal(first.added, source.items.length);
  assert.equal(first.after.currency, "ZWG");
  assert.equal(first.after.items[0].calendarEventId, undefined);
  assert.deepEqual(first.after.budgets, source.budgets);
  assert.equal(first.after.items[0].setAside, 124.05);
  assert.equal(empty.items.length, 0);
  first.after.items[0].title = "Changed on Drive";
  const retry = previewDeviceCopy(raw, first.after);
  assert.equal(retry.added + retry.budgets + retry.skips, 0);
  assert.equal(retry.after.items[0].title, "Changed on Drive");
  assert.throws(() => previewDeviceCopy(raw, { ...empty, currency: "USD" }), /currencies/);
  assert.throws(() => previewDeviceCopy(raw, emptyYear(2028)), /Open 2027/);
});

test("a repeat created independently in Drive keeps its id and receives the device budget link", () => {
  const { previewDeviceCopy } = load("lib/device-copy");
  const source = example();
  const fee = source.items[0];
  fee.seriesId = "fees";
  fee.repeat = "yearly";
  const drive = { ...empty, currency: "ZWG", items: [{ ...fee, id: "existing" }] };
  const { after } = previewDeviceCopy(JSON.stringify(source), drive);
  assert.equal(after.items.length, source.items.length);
  assert.equal(after.budgets[0].lines[0].itemId, "existing");
});

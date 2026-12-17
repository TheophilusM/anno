const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { restoreRemoval } = load("lib/undo");
const { seedYear } = load("lib/seed");
const { skipOccurrence, skipKey, expandMonthly } = load("lib/repeat");
const { newBudget, lineFromItem, detachItem } = load("lib/budget");

test("undo restores repeat exceptions, links and balances without republishing", () => {
  const before = seedYear(2027);
  const source = { ...before.items[0], repeat: "monthly", setAside: 50, sharedEventId: "s", calendarEventId: "c" };
  before.items = expandMonthly([source]);
  before.items[1].related = [source.id];
  before.items[1].calendarEventId = "other";
  const budget = { ...newBudget(1, 2027), lines: [lineFromItem(source)] };
  before.budgets = [budget];
  const after = { ...before, skipped: [skipKey(source)], items: skipOccurrence(before.items, source.id),
    budgets: [detachItem(budget, source)] };
  const restored = restoreRemoval({ before, after }, after);
  assert.equal(restored.items.length, 12);
  assert.equal(restored.items[0].setAside, 50);
  assert.equal(restored.items[0].calendarEventId, undefined);
  assert.equal(restored.items[0].sharedEventId, undefined);
  assert.equal(restored.items[1].calendarEventId, "other");
  assert.equal(restored.budgets[0].lines[0].itemId, source.id);
  assert.deepEqual(restored.items[1].related, [source.id]);
  assert.deepEqual(restored.skipped, before.skipped);
  assert.equal(source.sharedEventId, "s");
});

test("a later edit or file replacement invalidates undo", () => {
  const before = seedYear(2027);
  const after = { ...before, items: [] };
  assert.equal(restoreRemoval({ before, after }, { ...after }), null);
  assert.equal(restoreRemoval({ before, after }, seedYear(2028)), null);
});

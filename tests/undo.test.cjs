const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { restoreChange, rememberChange, remainingChanges } = load("lib/undo");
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
  const restored = restoreChange({ before, after }, after);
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
  assert.equal(restoreChange({ before, after }, { ...after }), null);
  assert.equal(restoreChange({ before, after }, seedYear(2028)), null);
});

test("undo a reschedule and the previous edit together with the original task deadline", () => {
  const before = seedYear(2027);
  const named = { ...before, items: [{ ...before.items[0], title: "Revised" }] };
  const moved = { ...named, items: [{ ...named.items[0], date: "2027-05-06", checklist: [] }] };
  let history = rememberChange([], { before, after: named, label: "Name" });
  history = rememberChange(history, { before: named, after: moved, label: "Date" });
  const previous = restoreChange(history.at(-1), moved);
  assert.deepEqual(previous.items, named.items);
  history = remainingChanges(history, previous);
  assert.deepEqual(restoreChange(history[0], previous).items, before.items);
});

test("undo cannot resurrect publishing ids after undoing deletion and an older edit", () => {
  const before = seedYear(2027);
  before.items[0].sharedEventId = "shared";
  before.items[0].calendarEventId = "personal";
  const named = { ...before, items: [{ ...before.items[0], title: "New" }] };
  const deleted = { ...before, items: [] };
  const previous = restoreChange({ before: named, after: deleted }, deleted);
  const restored = restoreChange({ before, after: previous }, previous);
  assert.equal(restored.items[0].sharedEventId, undefined);
  assert.equal(restored.items[0].calendarEventId, undefined);
});

test("typing in one field is one edit and only the latest ten changes are kept", () => {
  const before = seedYear(2027);
  const label = "Budget";
  const first = { ...before };
  let history = rememberChange([], { before, after: first, label, group: "name" }, 50);
  let plan = { ...first };
  history = rememberChange(history, { before: first, after: plan, label, group: "name" }, 150);
  assert.equal(history.length, 1);
  assert.equal(history[0].before, before);
  for (let i = 0; i < 15; i++) {
    const next = { ...plan };
    history = rememberChange(history, { before: plan, after: next, label: String(i) });
    plan = next;
  }
  assert.equal(history.length, 10);
  assert.equal(history[0].label, "5");
});

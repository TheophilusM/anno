/*
 * Module: Someday tests
 * Purpose: check undated plans wherever a date used to be required.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-17
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { parseImport, exportText } = load("lib/item-json");
const { itemStatus, whenLabel } = load("lib/format");
const { nextTasks } = load("lib/year-view");
const idea = { ...load("lib/seed").seedYear(2027).items[0], date: "", end: null, repeat: "none" };

test("Someday survives export and import without inventing a date", () => {
  const read = parseImport(exportText([idea]), 2027);
  assert.equal(read.ok, true);
  assert.equal(read.items[0].date, "");
  assert.equal(whenLabel(read.items[0]), "Someday");
  for (const patch of [{ end: "2027-02-01" }, { repeat: "monthly" }, { date: undefined }]) {
    assert.equal(parseImport(JSON.stringify({ ...idea, ...patch }), 2027).ok, false);
  }
  assert.equal(parseImport(exportText([idea]), 2027, [{ ...idea, date: "2027-01-01", sharedEventId: "saved" }]).ok, false);
});

test("an explicit deadline counts even if the plan has no date", () => {
  const plan = { ...idea, checklist: [{ id: "a", text: "Quote", done: false, due: "2027-02-02" }] };
  assert.equal(itemStatus(plan, new Date(2027, 1, 3)), "Overdue");
  assert.equal(nextTasks([plan])[0].due, "2027-02-02");
});

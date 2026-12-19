/*
 * Module: Checklist operation tests
 * Purpose: what a checklist edit must and must not disturb.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-19
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const tasks = load("lib/checklist-ops");

const STAMP = "2026-01-01T00:00:00.000Z";
const AT = "2027-06-06T00:00:00.000Z";

const item = (id, checklist = []) => ({
  id, title: `Plan ${id}`, kind: "routine", category: "event", repeat: "none",
  date: "2027-01-01", budget: 0, spent: 0, weight: "normal",
  checklist, links: [], expenses: [], estimates: [], people: [],
  createdAt: STAMP, updatedAt: STAMP,
});

const task = (id, over = {}) => ({ id, text: `Task ${id}`, done: false, ...over });

test("a task is added to the right plan only", () => {
  const out = tasks.addTask("a", "Book flights", AT)([item("a"), item("b")]);
  assert.deepEqual(out[0].checklist.map((c) => c.text), ["Book flights"]);
  assert.deepEqual(out[1].checklist, []);
});

test("adding a task stamps its plan, because a merge reads that stamp", () => {
  const out = tasks.addTask("a", "Book flights", AT)([item("a"), item("b")]);
  assert.equal(out[0].updatedAt, AT);
  assert.equal(out[1].updatedAt, STAMP, "the plan that did not change keeps its stamp");
});

test("ticking a task flips only that one", () => {
  const out = tasks.toggleTask("a", "t1", AT)([item("a", [task("t1"), task("t2")])]);
  assert.equal(out[0].checklist[0].done, true);
  assert.equal(out[0].checklist[1].done, false);
});

test("ticking twice returns to where it started", () => {
  const start = [item("a", [task("t1")])];
  const out = tasks.toggleTask("a", "t1", AT)(tasks.toggleTask("a", "t1", AT)(start));
  assert.equal(out[0].checklist[0].done, false);
});

test("renaming keeps the deadline and the tick", () => {
  const out = tasks.renameTask("a", "t1", "New wording", AT)([
    item("a", [task("t1", { done: true, due: "2027-03-01" })]),
  ]);
  assert.equal(out[0].checklist[0].text, "New wording");
  assert.equal(out[0].checklist[0].done, true);
  assert.equal(out[0].checklist[0].due, "2027-03-01");
});

test("a deadline can be set and cleared", () => {
  const set = tasks.setTaskDue("a", "t1", "2027-03-01", AT)([item("a", [task("t1")])]);
  assert.equal(set[0].checklist[0].due, "2027-03-01");
  const cleared = tasks.setTaskDue("a", "t1", null, AT)(set);
  assert.equal(cleared[0].checklist[0].due, null);
});

test("removing a task leaves the others and the plan itself alone", () => {
  const out = tasks.dropTask("a", "t1", AT)([item("a", [task("t1"), task("t2")])]);
  assert.deepEqual(out[0].checklist.map((c) => c.id), ["t2"]);
  assert.equal(out[0].title, "Plan a");
});

test("an edit aimed at a plan that is not there changes nothing", () => {
  const before = [item("a", [task("t1")])];
  assert.deepEqual(tasks.toggleTask("missing", "t1", AT)(before), before);
});

test("no edit mutates what it was given", () => {
  const before = [item("a", [task("t1")])];
  const copy = JSON.parse(JSON.stringify(before));
  tasks.addTask("a", "x", AT)(before);
  tasks.toggleTask("a", "t1", AT)(before);
  tasks.renameTask("a", "t1", "y", AT)(before);
  tasks.dropTask("a", "t1", AT)(before);
  assert.deepEqual(before, copy);
});

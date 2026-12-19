/*
 * Module: Budget operation tests
 * Purpose: the edits a budget can take, now that they are reachable without
 *          rendering the planner.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-19
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const ops = load("lib/budget-ops");

const STAMP = "2026-01-01T00:00:00.000Z";

const budget = (id, over = {}) => ({
  id,
  name: `Budget ${id}`,
  month: null,
  year: 2027,
  lines: [],
  income: [],
  updatedAt: STAMP,
  ...over,
});

const line = (id, amount = 100) => ({ id, label: `Line ${id}`, amount, itemId: null });
const income = (id, amount = 500) => ({ id, label: `Income ${id}`, amount });

test("adding a budget leaves the existing ones untouched", () => {
  const made = budget("new");
  const out = ops.addBudget(made)([budget("a")]);
  assert.deepEqual(out.map((b) => b.id), ["a", "new"]);
  assert.equal(out[0].updatedAt, STAMP, "the one already there is not restamped");
});

test("editing one budget does not touch its neighbour", () => {
  const out = ops.editBudget("a", { name: "Renamed" })([budget("a"), budget("b")]);
  assert.equal(out[0].name, "Renamed");
  assert.equal(out[1].name, "Budget b");
  assert.equal(out[1].updatedAt, STAMP, "b was not part of this edit");
});

test("an edit stamps the budget it changed", () => {
  const out = ops.editBudget("a", { name: "Renamed" }, "2027-05-05T00:00:00.000Z")([budget("a")]);
  assert.equal(out[0].updatedAt, "2027-05-05T00:00:00.000Z");
});

test("editing a budget that is not there changes nothing", () => {
  const before = [budget("a")];
  assert.deepEqual(ops.editBudget("missing", { name: "No" })(before), before);
});

test("removing a budget takes only that one", () => {
  const out = ops.dropBudget("b")([budget("a"), budget("b"), budget("c")]);
  assert.deepEqual(out.map((b) => b.id), ["a", "c"]);
});

test("a line is added to the right budget and the other keeps its lines", () => {
  const out = ops.addLine("a", line("l2"))([
    budget("a", { lines: [line("l1")] }),
    budget("b", { lines: [line("x")] }),
  ]);
  assert.deepEqual(out[0].lines.map((l) => l.id), ["l1", "l2"]);
  assert.deepEqual(out[1].lines.map((l) => l.id), ["x"]);
});

test("editing a line changes that line only", () => {
  const out = ops.editLine("a", "l1", { amount: 250 })([
    budget("a", { lines: [line("l1"), line("l2")] }),
  ]);
  assert.equal(out[0].lines[0].amount, 250);
  assert.equal(out[0].lines[1].amount, 100);
  assert.equal(out[0].lines[0].label, "Line l1", "a patch is a patch, not a replacement");
});

test("removing a line leaves the rest of the budget alone", () => {
  const out = ops.dropLine("a", "l1")([
    budget("a", { name: "Keep me", lines: [line("l1"), line("l2")], income: [income("i1")] }),
  ]);
  assert.deepEqual(out[0].lines.map((l) => l.id), ["l2"]);
  assert.equal(out[0].name, "Keep me");
  assert.deepEqual(out[0].income.map((i) => i.id), ["i1"], "income is not a line");
});

test("income and lines do not reach into each other", () => {
  const start = [budget("a", { lines: [line("l1")], income: [income("i1")] })];
  assert.deepEqual(ops.dropIncome("a", "i1")(start)[0].lines.map((l) => l.id), ["l1"]);
  assert.deepEqual(ops.addIncome("a", income("i2"))(start)[0].lines.map((l) => l.id), ["l1"]);
});

test("editing income changes that entry only", () => {
  const out = ops.editIncome("a", "i1", { amount: 900 })([
    budget("a", { income: [income("i1"), income("i2")] }),
  ]);
  assert.equal(out[0].income[0].amount, 900);
  assert.equal(out[0].income[1].amount, 500);
});

test("a line edit stamps the budget, because a merge reads those stamps", () => {
  const out = ops.editLine("a", "l1", { amount: 1 }, "2027-07-07T00:00:00.000Z")([
    budget("a", { lines: [line("l1")] }),
  ]);
  assert.equal(out[0].updatedAt, "2027-07-07T00:00:00.000Z");
});

test("no edit mutates what it was given", () => {
  const before = [budget("a", { lines: [line("l1")], income: [income("i1")] })];
  const copy = JSON.parse(JSON.stringify(before));
  ops.editBudget("a", { name: "x" })(before);
  ops.addLine("a", line("l9"))(before);
  ops.dropLine("a", "l1")(before);
  ops.editIncome("a", "i1", { amount: 7 })(before);
  ops.dropBudget("a")(before);
  assert.deepEqual(before, copy, "every transform returns new objects");
});

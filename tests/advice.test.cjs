/*
 * Module: Advice tests
 * Purpose: the year reading itself back. The risk in a module like this is
 *          not a wrong number, it is talking too much, so most of these pin
 *          down when it stays quiet.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-18
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

const { adviseYear } = load("lib/advice");

const TODAY = "2027-01-01";

function item(over = {}) {
  return {
    id: over.id ?? "i" + Math.random().toString(36).slice(2),
    title: "A plan",
    date: "2027-03-10",
    end: null,
    kind: "celebration",
    category: "event",
    weight: "normal",
    budget: 0,
    spent: 0,
    setAside: 0,
    people: [],
    note: "",
    where: null,
    checklist: [],
    expenses: [],
    estimates: [],
    links: [],
    completedAt: null,
    createdAt: TODAY,
    updatedAt: TODAY,
    ...over,
  };
}

const year = (items) => ({ schemaVersion: 1, year: 2027, items, updatedAt: TODAY });
const ids = (notes) => notes.map((n) => n.id);

test("an empty year has nothing to say", () => {
  assert.deepEqual(adviseYear(year([]), TODAY), []);
});

test("an ordinary year says nothing", () => {
  const notes = adviseYear(year([
    item({ date: "2027-04-01", budget: 100 }),
    item({ date: "2027-06-01", budget: 100 }),
    item({ date: "2027-09-01", budget: 100 }),
  ]), TODAY);
  assert.deepEqual(notes, [], "a year with nothing wrong must not be given advice anyway");
});

test("small recurring bills do not each earn a warning", () => {
  /* The shape of a real December: one big commitment and a row of
   * subscriptions. Only the big one is worth interrupting for. */
  const notes = adviseYear(year([
    item({ id: "stand", title: "Stand", date: "2027-01-20", budget: 2000 }),
    item({ id: "netflix", title: "Netflix", date: "2027-01-20", budget: 10 }),
    item({ id: "youtube", title: "YouTube", date: "2027-01-20", budget: 4 }),
    item({ id: "apple", title: "Apple", date: "2027-01-20", budget: 4 }),
  ]), TODAY);
  const raised = notes.filter((n) => n.id.startsWith("unfunded")).map((n) => n.id);
  assert.deepEqual(raised, ["unfunded-stand"], "the subscriptions are noise, not news");
});

test("two major plans in one month is worth saying", () => {
  const notes = adviseYear(year([
    item({ id: "a", title: "Wedding", date: "2027-06-05", weight: "major" }),
    item({ id: "b", title: "Move house", date: "2027-06-25", weight: "major" }),
  ]), TODAY);
  assert.ok(ids(notes).includes("crowded-5"), "June holds both");
  const note = notes.find((n) => n.id === "crowded-5");
  assert.deepEqual(note.items.sort(), ["a", "b"]);
});

test("one major plan in a month is not crowding", () => {
  const notes = adviseYear(year([
    item({ date: "2027-06-05", weight: "major" }),
    item({ date: "2027-06-25", weight: "normal" }),
  ]), TODAY);
  assert.equal(notes.filter((n) => n.id.startsWith("crowded")).length, 0);
});

test("two major plans days apart is a collision", () => {
  const notes = adviseYear(year([
    item({ id: "a", title: "Trip", date: "2027-04-01", end: "2027-04-08", weight: "major" }),
    item({ id: "b", title: "Exam", date: "2027-04-10", weight: "major" }),
  ]), TODAY);
  const hit = notes.find((n) => n.id.startsWith("collision"));
  assert.ok(hit, "two days between a trip ending and an exam is worth flagging");
  assert.deepEqual(hit.items, ["a", "b"]);
});

test("major plans a month apart do not collide", () => {
  const notes = adviseYear(year([
    item({ date: "2027-04-01", weight: "major" }),
    item({ date: "2027-05-20", weight: "major" }),
  ]), TODAY);
  assert.equal(notes.filter((n) => n.id.startsWith("collision")).length, 0);
});

test("money owed soon with nothing put aside is raised", () => {
  const notes = adviseYear(year([
    item({ id: "a", title: "School fees", date: "2027-01-20", budget: 1600 }),
  ]), TODAY);
  const hit = notes.find((n) => n.id === "unfunded-a");
  assert.ok(hit, "due in 19 days and nothing saved");
  assert.match(hit.title, /still needs \$1,600/, "the shortfall is the useful part");
  assert.match(hit.detail, /Nothing has been paid or set aside/);
});

test("a dollar saved does not silence a thousand owed", () => {
  const notes = adviseYear(year([
    item({ id: "a", title: "School fees", date: "2027-01-20", budget: 1600, setAside: 1 }),
  ]), TODAY);
  const hit = notes.find((n) => n.id === "unfunded-a");
  assert.ok(hit, "checking saved > 0 used to drop this entirely");
  assert.match(hit.title, /still needs \$1,599/);
});

test("a part-paid plan is reported as part paid, not as untouched", () => {
  const notes = adviseYear(year([
    item({ id: "a", title: "School fees", date: "2027-01-20", budget: 1000, spent: 400, setAside: 200 }),
  ]), TODAY);
  const hit = notes.find((n) => n.id === "unfunded-a");
  assert.ok(hit);
  assert.match(hit.title, /still needs \$400/, "1000 less 400 paid less 200 saved");
  assert.match(hit.detail, /paid \$400 and set aside \$200/);
});

test("an overdue payment is raised, and said to be overdue", () => {
  const notes = adviseYear(year([
    item({ id: "a", title: "School fees", date: "2026-12-10", budget: 1600 }),
  ]), TODAY);
  const hit = notes.find((n) => n.id === "unfunded-a");
  assert.ok(hit, "a missed payment is the most worth saying of all");
  assert.match(hit.title, /was due .* ago/);
});

test("money owed far off is left alone", () => {
  const notes = adviseYear(year([
    item({ id: "a", date: "2027-11-20", budget: 1600 }),
  ]), TODAY);
  assert.equal(notes.filter((n) => n.id.startsWith("unfunded")).length, 0,
    "a bill eleven months out is not news");
});

test("money already set aside is not raised", () => {
  const notes = adviseYear(year([
    item({ id: "a", date: "2027-01-20", budget: 1600, setAside: 1600 }),
  ]), TODAY);
  assert.equal(notes.filter((n) => n.id.startsWith("unfunded")).length, 0);
});

test("a finished plan raises no scheduling notes, and none at all once settled", () => {
  const notes = adviseYear(year([
    item({ date: "2027-01-20", budget: 1600, spent: 1600, completedAt: TODAY }),
    item({ date: "2027-06-05", weight: "major", completedAt: TODAY }),
    item({ date: "2027-06-09", weight: "major", completedAt: TODAY }),
  ]), TODAY);
  assert.deepEqual(notes, [], "two major plans days apart do not collide once they have happened");
});

test("a finished plan that still owes money is raised anyway", () => {
  const notes = adviseYear(year([
    item({ id: "a", title: "Cape Town", date: "2027-01-20", budget: 1600, spent: 1000, completedAt: TODAY }),
  ]), TODAY);
  // The trip happening does not pay the balance, which is the whole point.
  assert.ok(notes.find((n) => n.id === "unfunded-a"), "money outlives the activity");
});

test("spending past the budget is flagged", () => {
  const notes = adviseYear(year([
    item({ id: "a", title: "Garden room", budget: 3000, spent: 3400 }),
  ]), TODAY);
  assert.ok(ids(notes).includes("over-a"));
});

test("a month holding most of the money is worth knowing", () => {
  const notes = adviseYear(year([
    item({ date: "2027-02-01", budget: 8000 }),
    item({ date: "2027-05-01", budget: 500 }),
    item({ date: "2027-09-01", budget: 500 }),
  ]), TODAY);
  const hit = notes.find((n) => n.id === "concentrated-1");
  assert.ok(hit);
  assert.match(hit.title, /89%/);
});

test("a year whose money is all in one month because there is only one month says nothing", () => {
  const notes = adviseYear(year([item({ date: "2027-02-01", budget: 8000 })]), TODAY);
  assert.equal(notes.filter((n) => n.id.startsWith("concentrated")).length, 0,
    "there is nothing to compare it against");
});

test("undated plans are left out of all of it", () => {
  const notes = adviseYear(year([
    item({ date: "", weight: "major", budget: 9000 }),
    item({ date: "", weight: "major", budget: 9000 }),
  ]), TODAY);
  assert.deepEqual(notes, [], "someday is not a month and cannot be crowded");
});

test("the most pressing note comes first", () => {
  const notes = adviseYear(year([
    item({ date: "2027-02-01", budget: 8000 }),
    item({ date: "2027-05-01", budget: 500 }),
    item({ id: "o", budget: 100, spent: 400 }),
  ]), TODAY);
  assert.equal(notes[0].tone, "warn", "an overspend outranks an observation about shape");
});

test("the panel leads with what is overdue, then what is soonest and largest", () => {
  const notes = adviseYear(year([
    item({ id: "far", title: "Far off", date: "2027-02-20", budget: 2000 }),
    item({ id: "late", title: "Overdue", date: "2026-12-10", budget: 900 }),
    item({ id: "soon", title: "Soon", date: "2027-01-05", budget: 1500 }),
  ]), TODAY);
  const owed = notes.filter((n) => n.id.startsWith("unfunded")).map((n) => n.id);
  assert.deepEqual(owed, ["unfunded-late", "unfunded-soon", "unfunded-far"]);
});

test("a December plan running into January collides with a January one", () => {
  // The trip lives in last year's file; the grid already counts it in January.
  const visiting = [item({ id: "trip", title: "Cape Town", date: "2026-12-29", end: "2027-01-04", weight: "major" })];
  const notes = adviseYear(year([
    item({ id: "proj", title: "Garden room", date: "2027-01-06", weight: "major" }),
  ]), TODAY, visiting);
  assert.ok(
    notes.some((n) => n.id.startsWith("collision")),
    "two major commitments days apart are a collision whatever file they are in",
  );
});

test("a month is crowded by what carries into it from the year before", () => {
  const visiting = [item({ id: "trip", title: "Cape Town", date: "2026-12-29", end: "2027-01-20", weight: "major" })];
  const notes = adviseYear(year([
    item({ id: "proj", title: "Garden room", date: "2027-01-25", weight: "major" }),
  ]), TODAY, visiting);
  assert.ok(notes.some((n) => n.id.startsWith("crowded")), "two majors in January, one of them visiting");
});

test("a visiting plan's money stays in its own year", () => {
  const visiting = [item({ id: "trip", title: "Cape Town", date: "2026-12-29", end: "2027-01-04", budget: 9000 })];
  const notes = adviseYear(year([
    item({ id: "a", title: "Small thing", date: "2027-06-01", budget: 100 }),
  ]), TODAY, visiting);
  assert.equal(
    notes.filter((n) => n.id.startsWith("unfunded-trip") || n.id.startsWith("over-trip")).length,
    0,
    "its budget belongs to the year it starts in, so this year says nothing about it",
  );
});

test("an undated plan with a payment deadline is still warned about", () => {
  // Forecast counted this one; Review used to say nothing.
  const notes = adviseYear(year([
    item({ id: "someday", title: "Japan trip", date: "", paymentDue: "2027-02-01", budget: 600, weight: "major" }),
  ]), "2027-01-20");
  assert.ok(
    notes.some((n) => n.id === "unfunded-someday"),
    "a deposit due in February is a commitment whether or not the trip has a date",
  );
});

test("a funding note points at the month the money is due, not the activity", () => {
  const notes = adviseYear(year([
    item({ id: "trip", title: "Cape Town", date: "2027-03-10", paymentDue: "2027-01-28", budget: 900, weight: "major" }),
  ]), "2027-01-20");
  const note = notes.find((n) => n.id === "unfunded-trip");
  assert.equal(note.month, 0, "January, where the deadline falls - not March");
});

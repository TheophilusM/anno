/*
 * Module: Looking ahead tests
 * Purpose: the next few weeks, counted from what is already recorded.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-19
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { lookingAhead } = load("lib/ahead");

const TODAY = "2027-01-01";

const item = (over) => ({
  id: "a", title: "A plan", kind: "routine", category: "event", repeat: "none",
  budget: 0, spent: 0, weight: "normal",
  checklist: [], links: [], expenses: [], estimates: [], people: [],
  createdAt: TODAY, updatedAt: TODAY, ...over,
});

const year = (items) => ({ year: 2027, items, budgets: [], skipped: [], currency: "USD", updatedAt: TODAY });
const other = (y, items, currency) => ({ year: y, items, budgets: [], skipped: [], currency: currency ?? "USD", updatedAt: TODAY });

/* Totals are per currency now, so the tests ask for the one they mean. */
const owed = (out, currency) => out.owed.find((o) => o.currency === (currency ?? "USD")) ?? { due: 0, saved: 0, shortfall: 0 };

test("an empty year has nothing ahead of it", () => {
  const out = lookingAhead(year([]), [], TODAY, 30);
  assert.deepEqual(out.plans, []);
  assert.deepEqual(out.tasks, []);
  assert.deepEqual(out.owed, []);
});

test("a plan inside the window counts and one beyond it does not", () => {
  const out = lookingAhead(year([
    item({ id: "near", date: "2027-01-20" }),
    item({ id: "far", date: "2027-04-01" }),
  ]), [], TODAY, 30);
  assert.deepEqual(out.plans.map((i) => i.id), ["near"]);
});

test("the window can be widened", () => {
  const out = lookingAhead(year([
    item({ id: "near", date: "2027-01-20" }),
    item({ id: "mid", date: "2027-02-20" }),
    item({ id: "far", date: "2027-04-01" }),
  ]), [], TODAY, 60);
  assert.deepEqual(out.plans.map((i) => i.id), ["near", "mid"]);
});

test("a plan already running is still something the window has to hold", () => {
  const out = lookingAhead(year([
    item({ id: "trip", date: "2026-12-28", end: "2027-01-06" }),
  ]), [], TODAY, 30);
  assert.deepEqual(out.plans.map((i) => i.id), ["trip"], "it started before today and has not finished");
});

test("commitments carried in from the year before are included", () => {
  const before = other(2026, [item({ id: "trip", date: "2026-12-29", end: "2027-01-04" })]);
  const out = lookingAhead(year([item({ id: "here", date: "2027-01-10" })]), [before], TODAY, 30);
  assert.deepEqual(out.plans.map((i) => i.id), ["trip", "here"], "in date order, whatever file they are in");
});

test("finished plans and undated intentions are left out", () => {
  const out = lookingAhead(year([
    item({ id: "done", date: "2027-01-10", completedAt: TODAY }),
    item({ id: "someday", date: "" }),
  ]), [], TODAY, 30);
  assert.deepEqual(out.plans, []);
});

test("open deadlines inside the window are listed, ticked ones are not", () => {
  const out = lookingAhead(year([
    item({
      id: "a", date: "2027-02-01", checklist: [
        { id: "t1", text: "Book flights", done: false, due: "2027-01-15" },
        { id: "t2", text: "Already did", done: true, due: "2027-01-16" },
        { id: "t3", text: "Later", done: false, due: "2027-06-01" },
      ],
    }),
  ]), [], TODAY, 30);
  assert.deepEqual(out.tasks.map((t) => t.due), ["2027-01-15"]);
});

test("money counts what is owed, not what the plan is worth", () => {
  const out = lookingAhead(year([
    item({ id: "a", date: "2027-01-20", budget: 1000, spent: 400, setAside: 200 }),
  ]), [], TODAY, 30);
  assert.equal(owed(out).due, 600, "1000 less the 400 already paid");
  assert.equal(owed(out).saved, 200);
  assert.equal(owed(out).shortfall, 400, "what still has to be found");
});

test("a fully funded payment leaves no shortfall", () => {
  const out = lookingAhead(year([
    item({ id: "a", date: "2027-01-20", budget: 1000, setAside: 1000 }),
  ]), [], TODAY, 30);
  assert.equal(owed(out).due, 1000);
  assert.equal(owed(out).shortfall, 0);
});

test("a settled plan owes nothing even inside the window", () => {
  const out = lookingAhead(year([
    item({ id: "a", date: "2027-01-20", budget: 1000, settled: true }),
  ]), [], TODAY, 30);
  assert.deepEqual(out.owed, []);
});

test("a payment due separately from the activity is counted on its own date", () => {
  const out = lookingAhead(year([
    item({ id: "a", date: "2027-06-01", paymentDue: "2027-01-10", budget: 500 }),
  ]), [], TODAY, 30);
  assert.equal(owed(out).due, 500, "the activity is months off but the money is not");
});

/*
 * The four below are the ones the outside review found. Each was counted
 * correctly by Forecast and silently dropped here, because this module wrote
 * its own eligibility rule instead of reusing that one.
 */

test("a payment in the next year counts when the window reaches it", () => {
  const next = other(2028, [item({ id: "fees", date: "2028-01-05", budget: 600 })]);
  const out = lookingAhead(other(2027, []), [next], "2027-12-20", 30);
  assert.equal(owed(out).due, 600, "sixteen days away, and in the next year's file");
});

test("a finished activity still owes what was never paid", () => {
  const out = lookingAhead(year([
    item({ id: "trip", date: "2027-01-10", completedAt: "2027-01-11", budget: 600 }),
  ]), [], TODAY, 30);
  assert.equal(owed(out).due, 600, "the trip being over does not settle the bill");
  assert.deepEqual(out.plans, [], "but it is no longer something to prepare for");
});

test("an undated plan with a payment deadline owes money", () => {
  const out = lookingAhead(year([
    item({ id: "someday", date: "", paymentDue: "2027-01-15", budget: 600 }),
  ]), [], TODAY, 30);
  assert.equal(owed(out).due, 600);
  assert.deepEqual(out.plans, [], "it has no date, so there is nothing to attend");
});

test("two currencies are never added together", () => {
  const rand = other(2028, [item({ id: "rent", date: "2028-01-05", budget: 400 })], "ZAR");
  const out = lookingAhead(
    other(2027, [item({ id: "fees", date: "2027-12-28", budget: 600 })]),
    [rand],
    "2027-12-20",
    30,
  );
  assert.deepEqual(out.owed.map((o) => [o.currency, o.due]), [["USD", 600], ["ZAR", 400]]);
});

test("Looking ahead and Forecast agree on what is owed in a period", () => {
  const { forecast } = load("lib/forecast");
  /* One of each awkward shape: part paid, paid early, finished, undated. */
  const items = [
    item({ id: "a", date: "2027-01-20", budget: 1000, spent: 400, setAside: 200 }),
    item({ id: "b", date: "2027-01-25", paymentDue: "2027-01-10", budget: 500 }),
    item({ id: "c", date: "2027-01-12", completedAt: "2027-01-13", budget: 300 }),
    item({ id: "d", date: "", paymentDue: "2027-01-18", budget: 250 }),
  ];
  const plan = year(items);
  const out = lookingAhead(plan, [], TODAY, 30);

  // Forecast's own rows, narrowed to the same window rather than re-filtered.
  const { lines } = forecast([plan], "USD", TODAY, TODAY, "monthly");
  const inWindow = lines.filter((r) => r.due >= TODAY && r.due <= "2027-01-31");
  const due = inWindow.reduce((sum, r) => sum + r.unpaid, 0) / 100;
  const shortfall = inWindow.reduce((sum, r) => sum + r.cents, 0) / 100;

  assert.equal(inWindow.length, 4, "all four are money Forecast counts");
  assert.equal(owed(out).due, due, "the same money, counted the same way");
  assert.equal(owed(out).shortfall, shortfall, "and the same shortfall");
});

/*
 * The figures open into what they are made of, so each one has to carry its
 * own items and the file they came from - a plan reached from the panel may
 * live in a neighbouring year.
 */

test("each total carries the plans it is made of, soonest payment first", () => {
  const out = lookingAhead(year([
    item({ id: "late", date: "2027-01-28", budget: 300 }),
    item({ id: "early", date: "2027-01-05", budget: 200 }),
    item({ id: "free", date: "2027-01-10" }),
  ]), [], TODAY, 30);
  assert.deepEqual(owed(out).items.map((i) => i.id), ["early", "late"], "and only the ones that owe");
});

test("a plan from another year says which year it came from", () => {
  const next = other(2028, [item({ id: "fees", date: "2028-01-05", budget: 600 })]);
  const here = other(2027, [item({ id: "mine", date: "2027-12-28", budget: 100 })]);
  const out = lookingAhead(here, [next], "2027-12-20", 30);
  const fees = owed(out).items.find((i) => i.id === "fees");
  assert.equal(out.yearOf.get(fees), 2028, "opening it has to look in the 2028 file");
  assert.equal(out.yearOf.get(owed(out).items.find((i) => i.id === "mine")), 2027);
});

test("each currency keeps its own plans apart", () => {
  const rand = other(2028, [item({ id: "rent", date: "2028-01-05", budget: 400 })], "ZAR");
  const out = lookingAhead(
    other(2027, [item({ id: "fees", date: "2027-12-28", budget: 600 })]),
    [rand],
    "2027-12-20",
    30,
  );
  assert.deepEqual(owed(out, "USD").items.map((i) => i.id), ["fees"]);
  assert.deepEqual(owed(out, "ZAR").items.map((i) => i.id), ["rent"]);
});

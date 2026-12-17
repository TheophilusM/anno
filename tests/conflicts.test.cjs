const { test } = require("node:test");
const assert = require("node:assert/strict");
const { conflicts, overlaps, nextOpening } = require("./load.cjs")("lib/conflicts");
const slot = { date: "2027-01-01", time: "10:00", minutes: 60, budget: 400, checklist: [] };

test("back-to-back appointments fit, including at midnight", () => {
  const items = ["09:00", "09:45", "11:00"].map((time) => ({ ...slot, time }));
  assert.deepEqual(overlaps(slot, items), [items[1]]);
  const eve = { date: "2026-12-31", time: "23:45", minutes: 30 };
  assert.deepEqual(overlaps(eve, [{ ...slot, time: "00:15" }, { ...slot, time: "00:10" }]).map((i) => i.time), ["00:10"]);
});

test("the next opening fits a whole holiday and stays within the allowed period", () => {
  const trip = { ...slot, time: null, end: "2027-01-04" };
  const school = [{ date: "2027-01-05" }];
  assert.equal(nextOpening(trip, school, "2027-12-31", slot.date), "2027-01-06");
  assert.equal(nextOpening(trip, school, "2027-01-05", slot.date), null);
});

test("check preparation and monthly income without counting linked costs twice", () => {
  const budget = { month: 1, income: [{ expected: 450 }], lines: [{ itemId: "trip", planned: 400 }, { planned: 100 }] };
  const candidate = { ...slot, checklist: [{ due: "2027-01-02" }, { due: "2026-12-01", done: true }] };
  const result = conflicts(candidate, slot, [
    { year: 2026, items: [{ date: "2026-12-29", end: "2027-01-04", budget: 200 }] },
    { year: 2027, items: [slot], budgets: [budget] },
  ], "2026-12-17");
  assert.equal(result.late.length, 1);
  assert.equal(result.clashes.length, 1);
  assert.equal(result.shortfalls[0].gap, 50);
});

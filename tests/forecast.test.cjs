const { test } = require("node:test");
const assert = require("node:assert/strict");
const { forecast } = require("./load.cjs")("lib/forecast");

test("aggregate unpaid commitments across years in cents, including money needed before payday", () => {
  const fee = { id: "fees", date: "2027-02-28", budget: 101.01, spent: 1 };
  const result = forecast([
    { year: 2026, items: [{ ...fee, date: "2026-12-24", budget: 10 }] },
    { year: 2027, items: [fee, { ...fee, date: "2027-03-31" }, { ...fee, date: "" },
      { ...fee, completedAt: "done", settled: true }, { ...fee, spent: 110 }], budgets: [{ lines: [{ itemId: "fees" }] }] },
    { year: 2028, currency: "ZAR", items: [fee] },
  ], "USD", "2026-12-20", "2026-12-31", "monthly");
  assert.equal(result.now, 900);
  assert.equal(result.total, 20902);
  assert.equal(result.excluded, 1);
  assert.equal(result.paydays[0].cents, 5835);
  assert.deepEqual(result.paydays.map((p) => p.date), ["2026-12-31", "2027-01-31", "2027-02-28", "2027-03-31"]);
  assert.equal(result.paydays.reduce((a, p) => a + p.cents, result.now), result.total);
});

test("weekly and fortnightly include the due date, without rounding up every payment", () => {
  const years = [{ year: 2027, items: [{ date: "2027-01-15", budget: 0.02, spent: 0 }] }];
  const run = (freq) => forecast(years, "USD", "2027-01-01", "2027-01-01", freq);
  assert.deepEqual(run("weekly").paydays.map((p) => p.cents), [1, 1, 0]);
  assert.deepEqual(run("fortnightly").paydays.map((p) => p.cents), [1, 1]);
});

test("a saved schedule stays in its planner and cannot start in the past", () => {
  const { paySchedule } = require("./load.cjs")("lib/forecast");
  const store = new Map([["demo.first", "2026-12-25"], ["demo.frequency", "weekly"]]);
  global.sessionStorage = { getItem: (k) => store.get(k) };
  assert.deepEqual(paySchedule("demo", "2026-12-17"), { first: "2026-12-25", frequency: "weekly" });
  assert.deepEqual(paySchedule("device", "2026-12-17"), { first: "2026-12-17", frequency: "monthly" });
  assert.equal(paySchedule("demo", "2026-12-26").first, "2026-12-26");
});

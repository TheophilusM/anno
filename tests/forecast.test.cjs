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
  const disk = new Map();
  global.localStorage = { getItem: (k) => disk.get(k), setItem: (k, v) => disk.set(k, v) };
  global.sessionStorage = { getItem: (k) => store.get(k) };
  assert.deepEqual(paySchedule("demo", "2026-12-17"), { first: "2026-12-25", anchor: "2026-12-25", frequency: "weekly", confirmed: true });
  assert.deepEqual(paySchedule("device", "2026-12-17"), { first: "2026-12-17", anchor: "2026-12-17", frequency: "monthly", confirmed: false });
  store.clear();
  assert.equal(paySchedule("demo", "2026-12-26").first, "2027-01-01");
});

test("assumptions and invalid dates stay unconfirmed until a schedule is saved", () => {
  const { paySchedule, saveSchedule } = require("./load.cjs")("lib/forecast");
  const disk = new Map();
  global.localStorage = { getItem: k => disk.get(k), setItem: (k, v) => disk.set(k, v) };
  global.sessionStorage = { getItem: () => null };
  const read = () => paySchedule("one", "2027-01-02");
  assert.equal(read().confirmed, false);
  assert.equal(disk.size, 0);
  disk.set("one.first", "2027-02-30");
  disk.set("one.frequency", "monthly");
  assert.equal(read().confirmed, false);
  saveSchedule("one", "2027-01-02", "monthly");
  assert.equal(read().confirmed, true);
  assert.equal(paySchedule("two", "2027-01-02").confirmed, false);
});

test("the monthly anchor survives February and the forecast end belongs to one year", () => {
  const { paySchedule, saveSchedule, forecastThrough } = require("./load.cjs")("lib/forecast");
  const disk = new Map([["a.through.2027", "2029"]]);
  global.localStorage = { getItem: (k) => disk.get(k), setItem: (k, v) => disk.set(k, v) };
  global.sessionStorage = { getItem: () => null };
  saveSchedule("a", "2027-01-31", "monthly");
  const { first, anchor, frequency } = paySchedule("a", "2027-02-02");
  assert.equal(first, "2027-02-28");
  const years = [{ year: 2027, items: [{ date: "2027-03-30", budget: 50, spent: 0 }] }];
  assert.deepEqual(forecast(years, "USD", first, first, frequency, 2027, anchor).paydays, [{ date:first, cents:5000 }]);
  assert.equal(paySchedule("a", "2027-03-01").first, "2027-03-31");
  assert.equal(forecastThrough("a", 2027, [2027, 2029]), 2029);
  assert.equal(forecastThrough("a", 2027, [2027]), 2027);
  assert.equal(forecastThrough("a", 2028, [2028, 2029]), 2028);
  assert.equal(forecastThrough("b", 2027, [2027, 2029]), 2027);
  saveSchedule("b", "2027-01-01", "fortnightly");
  assert.equal(paySchedule("b", "2027-01-16").first, "2027-01-29");
});

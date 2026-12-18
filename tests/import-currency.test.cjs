const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { exportText, parseImport, confirmImport, applyImport } = load("lib/item-json");
const trip = {
  id: "trip", kind: "trip", title: "Cape Town", date: "2027-02-27",
  budget: 4200, spent: 1850, setAside: 125,
  expenses: [{ id: "a", label: "Hotel", amount: 1600, fromSavings: 100 }],
  estimates: [{ id: "b", label: "Taxi", amount: 35 }],
  repeatDefaults: { budget: 3500 },
};
const year = { year: 2027, currency: "ZAR", items: [] };
const parse = (input, existing) => parseImport(JSON.stringify(input), year.year, existing);

test("a USD selection needs explicit amounts in rand, including savings and repeat defaults", async () => {
  const exported = exportText([trip], "USD");
  assert.equal(JSON.parse(exported).currency, "USD");
  const parsed = parseImport(exported, year.year);
  const approved = await confirmImport(parsed, year, async request => {
    assert.equal(request.from, "USD");
    assert.equal(request.to, "ZAR");
    assert.equal(request.fields.find(f => f.key === "spent").amount, 250);
    return { budget: 76000, saved: 2000, expense0: 28000, used0: 1800, spent: 4500, estimate0: 620, series: 65000 };
  });
  const [result] = applyImport(approved, []);
  assert.equal(result.budget, 76000);
  assert.equal(result.setAside, 2000);
  assert.equal(result.spent, 32500);
  assert.equal(result.expenses[0].fromSavings, 1800);
  assert.equal(result.estimates[0].amount, 620);
  assert.equal(result.repeatDefaults.budget, 65000);
  assert.equal(Object.hasOwn(result, "currency"), false);
});

test("an older file asks before applying costs and cancelling the second item cancels the batch", async () => {
  const parsed = parse([trip, { ...trip, id: "second", currency: "USD" }]);
  const seen = [];
  const result = await confirmImport(parsed, year, async request => {
    seen.push(request.from);
    return request.from ? null : Object.fromEntries(request.fields.map(f => [f.key, f.amount]));
  });
  assert.deepEqual(seen, ["", "USD"]);
  assert.equal(result, null);
  assert.equal(year.items.length, 0);
});

test("whole-year JSON supplies the currency, invalid and contradictory codes are rejected", async () => {
  const file = { ...year, items: [trip] };
  assert.equal((await confirmImport(parse(file), year, assert.fail))[0].budget, 4200);
  assert.equal(parse({ ...file, currency: "unknown" }).ok, false);
  assert.equal(parse({ ...file, items: [{ ...trip, currency: "USD" }] }).ok, false);
  assert.equal(parse({ ...trip, currency: null }).ok, false);
  const multi = JSON.parse(exportText([trip, { ...trip, id: "second" }], "GBP"));
  assert.deepEqual(multi.map(row => row.currency), ["GBP", "GBP"]);
});

test("a partial edit cannot convert existing local spending or savings", async () => {
  const existing = [trip];
  const patch = { id: "trip", currency: "USD", note: "Book on Monday" };
  const target = { ...year, items: existing };
  const [note] = await confirmImport(parse(patch, existing), target, assert.fail);
  assert.equal(note.spent, 1850);
  const [revised] = await confirmImport(parse({ ...patch, budget: 500 }, existing), target, async request => {
    assert.deepEqual(request.fields.map(f => f.key), ["budget"]);
    return { budget: 9000 };
  });
  assert.equal(revised.budget, 9000);
  assert.equal(revised.spent, 1850);
  assert.equal(revised.setAside, 125);
  assert.deepEqual(revised.expenses, trip.expenses);
});

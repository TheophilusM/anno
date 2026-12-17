const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { agenda } = load("lib/agenda");
const item = {
  id: "plan", title: "Fees", date: "2027-01-01", budget: 40, spent: 10, note: "hidden",
  checklist: [{ id: "task", text: "Check amount", due: "2026-12-31" }, { done: true, due: "2026-12-30" }],
};

test("extras are opt-in and a January payment appears in December", () => {
  const range = ["2026-12-01", "2026-12-31"];
  assert.deepEqual(agenda([item], [], ...range), []);
  const alerts = agenda([item, { ...item, completedAt: "done", settled: true }], ["tasks", "payments", "weekly"], ...range);
  assert.deepEqual(alerts.map((a) => a.date), ["2026-12-28", "2026-12-30", "2026-12-31"]);
  assert.match(alerts[0].detail, /Check amount/);
  assert.match(alerts[0].detail, /Payment for Fees/);
  assert.deepEqual(agenda([{ ...item, spent: 40 }], ["payments"], ...range), []);
});

test("calendar summaries have private alerts, escaped text and no notes or amounts", async () => {
  let file;
  global.document = { createElement: () => ({ click() {} }) };
  URL.createObjectURL = (blob) => { file = blob; return "blob:example"; };
  const alerts = agenda([{ ...item, title: "Fees, test\nEND:VEVENT" + "long".repeat(30) }], ["weekly"], "2026-12-28", "2026-12-28");
  load("lib/calendar").downloadAlerts(alerts, 2026);
  const ics = await file.text();
  assert.match(ics, /DTSTART:20261228T090000/);
  assert.match(ics, /CLASS:PRIVATE/);
  assert.match(ics, /BEGIN:VALARM/);
  assert.equal(ics.split("\r\nEND:VEVENT").length, 2);
  assert.doesNotMatch(ics, /hidden|budget|spent/);
  assert.ok(ics.split("\r\n").every((s) => Buffer.byteLength(s) <= 75));
});

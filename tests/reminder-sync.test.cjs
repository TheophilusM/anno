const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { agenda } = load("lib/agenda");

const plan = {
  id: "fees", title: "School fees", date: "2027-02-01", paymentDue: "2027-01-03",
  budget: 1600, spent: 0, remind: "1 week before", calendarEventId: "link",
  note: "not for reminders", checklist: [{ id: "confirm", text: "Check fees", due: "2027-01-05" }],
};
const linked = {
  id: "link", etag: "etag", extendedProperties: { private: { annoItemId: "fees" } },
  start: { date: "2027-01-01" }, end: { date: "2027-01-02" },
};
const today = "2026-12-17";
const target = { summary: "Anno", accessRole: "owner" };

function setup(t, calendar = target) {
  const writes = [];
  const events = new Map([[linked.id, linked]]);
  let tokens = 0;
  const { syncReminders } = load("lib/reminder-sync", { "./google-auth": {
    calendarConnected: () => true, storedAccount: () => ({ sub: "owner" }),
    calendarToken: async () => { tokens++; return "test"; }, forgetCalendarToken() {},
  } });
  global.localStorage = { getItem: () => null };
  t.mock.method(global, "fetch", async (url, init) => {
    if (calendar === 401) return new Response(null, { status: 401 });
    if (url.includes("/calendarList/")) return Response.json(calendar);
    assert.match(url, /calendars\/personal\/events/);
    if (!init.method) return Response.json({ items: [...events.values()] });
    const id = init.method === "POST" ? "added-" + writes.length : url.split("/").pop();
    const body = init.body && JSON.parse(init.body);
    writes.push({ id, method: init.method, body });
    if (init.method !== "POST") assert.equal(init.headers["If-Match"], "etag");
    if (init.method === "DELETE") events.delete(id);
    else events.set(id, { ...events.get(id), ...body, id, etag: "etag" });
    return Response.json({ id });
  });
  const run = (item, owner = "owner", live = true) => syncReminders(owner, "personal", [item],
    agenda([item], ["tasks", "payments", "weekly"], today, "2027-12-31"), today, () => live);
  return { writes, events, run, tokens: () => tokens };
}

test("linked events and private extras follow new dates, retries create no duplicates", async (t) => {
  const { writes, run, events } = setup(t);
  await run(plan);
  assert.equal(writes[0].method, "PATCH");
  assert.equal(writes[0].body.start.date, plan.date);
  assert.equal(writes[0].body.reminders.overrides[0].minutes, 10080);
  assert.doesNotMatch(JSON.stringify(writes), /1600|not for reminders/);
  const pending = [...events.values()].find((e) => e.extendedProperties.private.annoAlert === "pay-fees");
  assert.equal(pending.visibility, "private");
  assert.equal((await run(plan)).changed, 0);
  await run({ ...plan, paymentDue: "2027-01-08", remind: "none" });
  assert.equal(events.get(pending.id).start.dateTime, new Date("2027-01-07T09:00:00").toISOString());
  assert.deepEqual(events.get("link").reminders.overrides, []);
  await run({ ...plan, completedAt: today });
  assert.ok(events.has(pending.id));
  assert.deepEqual(events.get("link").reminders.overrides, []);
  await run({ ...plan, completedAt: today, settled: true });
  assert.deepEqual([...events.keys()], ["link"]);
});

test("avoid shared, primary and unowned calendars and never prompt on a background 401", async (t) => {
  for (const calendar of [{ ...target, summary: "Anno shared" }, { ...target, primary: true }, { ...target, accessRole: "writer" }]) {
    const { run, writes } = setup(t, calendar);
    await assert.rejects(run(plan), /personal/);
    assert.equal(writes.length, 0);
  }
  const { run, tokens } = setup(t, 401);
  await assert.rejects(run(plan, "another"), /Reconnect/);
  await assert.rejects(run(plan, "owner", false), /Reconnect/);
  assert.equal(tokens(), 0);
  await assert.rejects(run(plan), /Reconnect/);
  assert.equal(tokens(), 1);
});

test("an event id alone cannot authorise modifying an unrelated or imported event", async (t) => {
  const { run, events, writes } = setup(t);
  events.set("link", { ...linked, extendedProperties: {} });
  const finished = { ...plan, completedAt: today, settled: true };
  assert.equal((await run(finished)).missing, 1);
  events.set("link", linked);
  await run({ ...finished, sourceCalendarId: "personal" });
  assert.equal(writes.length, 0);
});

test("a reminder with invited guests is never modified, duplicated or removed", async (t) => {
  const { run, events, writes } = setup(t);
  await run(plan);
  const payment = [...events.values()].find((e) => e.extendedProperties.private.annoAlert === "pay-fees");
  payment.attendees = [{ self: true }];
  writes.length = 0;
  assert.equal((await run({ ...plan, paymentDue: "2027-01-04" })).missing, 1);
  assert.equal(writes.some((w) => w.id === payment.id || w.body?.extendedProperties?.private?.annoAlert === "pay-fees"), false);
  await run({ ...plan, settled: true });
  assert.ok(events.has(payment.id));
});

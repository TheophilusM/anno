const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { recordExpense } = load("lib/payment");
const { stamp } = load("lib/merge");
const { seedYear } = load("lib/seed");
const auth = { "./google-auth": {
  accessToken: async () => "test", storedAccount: () => ({ sub: "owner" }),
  calendarToken: async () => "test",
} };
const home = { mode: "drive", owner: "owner" };

function device() {
  const data = new Map([["anno.calendarId", "personal"], ["anno.shareCalendarId", "shared"]]);
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
    get length() { return data.size; },
    key: i => [...data.keys()][i],
  };
}

beforeEach(t => {
  const original = ["localStorage", "window", "Notification", "navigator"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  t.after(() => {
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: device() });
});

// Keep the actual Drive version checks, writes and retry logic in the test.
function drive(t, calendarRequest) {
  const year = seedYear(2027);
  const trip = year.items.find(i => i.kind === "trip");
  year.items = [trip];
  let version = 1;
  const state = { year, reject: false, collisions: 0 };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.startsWith("/calendar/v3/")) return calendarRequest(url, init);
    const meta = { id: "year", name: "anno-2027.json", version: String(version) };
    if (pathname.endsWith("/files")) {
      return Response.json({ files: [searchParams.get("q").includes("mimeType") ? { id: "folder" } : meta] });
    }
    assert.ok(pathname.endsWith("/files/year"));
    if (init.method === "PATCH") {
      if (state.reject) return new Response("Interrupted", { status: 503 });
      if (init.headers["If-Match"] !== meta.version) {
        state.collisions++;
        return new Response(null, { status: 412 });
      }
      state.year = JSON.parse(init.body);
      return Response.json({ ...meta, version: String(++version) });
    }
    if (searchParams.get("alt") === "media") return Response.json(state.year);
    return Response.json(meta, { headers: { ETag: meta.version } });
  });
  return state;
}

function change(file, patch) {
  const now = new Date().toISOString();
  file.plan = stamp(file.plan, { ...file.plan, updatedAt: now, items: [{ ...file.plan.items[0], ...patch }] }, now);
  file.dirty = true;
}

test("simultaneous saves keep both the expense and the note after the losing device reloads", async t => {
  const state = drive(t);
  const one = load("lib/year-storage", auth);
  const two = load("lib/year-storage", auth);
  const a = (await one.openFile(home, 2027)).file;
  const b = (await two.openFile(home, 2027)).file;
  const trip = a.plan.items[0];
  change(a, recordExpense(trip, { id: "taxi", label: "Taxi", amount: 100 }, false));
  change(b, { note: "Hotel booked" });
  await Promise.all([one.saveFile(a), two.saveFile(b)]);
  assert.equal(state.collisions, 1);
  for (const store of [one, two]) {
    const { file } = await store.openFile(home, 2027);
    const saved = file.plan.items[0];
    assert.equal(saved.spent, trip.spent + 100);
    assert.equal(saved.note, "Hotel booked");
    assert.equal(saved.expenses.filter(e => e.id === "taxi").length, 1);
    assert.equal(file.dirty, false);
  }
});

test("a Calendar write followed by a failed Drive save can be retried from another device", async t => {
  const calendar = load("lib/calendar", auth);
  const store = load("lib/year-storage", auth);
  const events = [];
  const state = drive(t, async (url, init) => {
    if (url.endsWith("/calendarList/personal")) return Response.json({ accessRole: "owner" });
    if (init.method === "POST") {
      const event = { ...JSON.parse(init.body), id: "event-" + events.length };
      events.push(event);
      return Response.json(event);
    }
    if (init.method === "PATCH") {
      assert.ok(url.endsWith("/events/event-0"));
      return Response.json(events[0]);
    }
    const key = new URL(url).searchParams.get("privateExtendedProperty");
    return Response.json({ items: events.filter(e => key === "annoItemId=" + e.extendedProperties.private.annoItemId) });
  });
  const { file } = await store.openFile(home, 2027);
  change(file, { calendarEventId: await calendar.pushItem(file.plan.items[0]) });
  const first = localStorage;
  store.keepDraft(file);
  state.reject = true;
  await assert.rejects(store.saveFile(file), /503/);
  assert.equal(state.year.items[0].calendarEventId, undefined);

  state.reject = false;
  globalThis.localStorage = device();
  const second = (await store.openFile(home, 2027)).file;
  change(second, { calendarEventId: await calendar.pushItem(second.plan.items[0]) });
  await store.saveFile(second);
  globalThis.localStorage = first;
  const resumed = (await store.openFile(home, 2027)).file;
  assert.equal(resumed.dirty, true);
  await store.saveFile(resumed);
  assert.equal(events.length, 1);
  assert.equal(state.year.items[0].calendarEventId, events[0].id);
  assert.equal((await store.openFile(home, 2027)).file.dirty, false);
});

test("a reader sees the selected fields, keeps a copy and loses access when removed", async t => {
  const owner = load("lib/share", auth);
  const reader = load("lib/share", { "./google-auth": { calendarToken: async () => "reader" } });
  let grant, event;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const path = new URL(url).pathname;
    if (init.headers.Authorization === "Bearer reader") {
      assert.equal(init.method, undefined);
      if (path.endsWith("/calendarList")) {
        return Response.json({ items: grant ? [{ id: "shared", summary: "Anno shared", accessRole: grant.role }] : [] });
      }
      assert.ok(grant && path.endsWith("/shared/events"));
      return Response.json({ items: [event] });
    }
    if (path.endsWith("/calendarList/shared")) return Response.json({ accessRole: "owner" });
    if (path.endsWith("/shared/events") && !init.method) return Response.json({ items: [] });
    if (path.endsWith("/shared/acl") && init.method === "POST") {
      grant = { ...JSON.parse(init.body), id: "person" };
      return Response.json(grant);
    }
    if (path.endsWith("/shared/events") && init.method === "POST") {
      event = { ...JSON.parse(init.body), id: "published" };
      return Response.json(event);
    }
    assert.equal(init.method, "DELETE");
    assert.ok(path.endsWith("/shared/acl/person"));
    grant = null;
    return new Response(null, { status: 204 });
  });
  const trip = seedYear(2027).items.find(i => i.kind === "trip");
  const viewer = await owner.addPerson("reader@example.invalid", await owner.readInvitation());
  assert.equal(grant.role, "reader");
  assert.equal(grant.scope.value, viewer.email);
  await owner.shareItem({ ...trip, shareHides: ["money", "note"] }, 2027, null, "ZAR");
  const [received] = await reader.readSharedWithMe(2027);
  assert.equal(received.item.title, trip.title);
  assert.equal(received.item.note, "");
  assert.equal(received.item.budget, 0);
  assert.equal(received.item.spent, 0);
  assert.equal(received.currency, undefined);
  const copied = reader.asMyOwn(received);
  await owner.removePerson(viewer.ruleId);
  assert.deepEqual(await reader.readSharedWithMe(2027), []);
  assert.equal(copied.title, trip.title);
  assert.equal(copied.sharedEventId, undefined);
});

test("the service worker receives one bundle for tomorrow's payment and task across a year boundary", async t => {
  const { agenda } = load("lib/agenda");
  const { turnOn, turnOff, tell } = load("lib/notify");
  const now = new Date(2026, 11, 31, 8, 59);
  t.mock.timers.enable({ apis: ["Date"], now });
  const delivered = [];
  const registration = { active: true, showNotification: async (title, opts) => delivered.push({ title, ...opts }) };
  globalThis.window = { Notification: { permission: "granted" } };
  globalThis.Notification = window.Notification;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {
    serviceWorker: { getRegistration: async () => registration },
  } });
  const fees = { id: "fees", title: "School fees", date: "2027-01-09", paymentDue: "2027-01-01",
    spent: 0, budget: 500, checklist: [{ id: "call", text: "Confirm amount", due: "2027-01-01" }] };
  const due = agenda([fees], ["tasks", "payments"], "2026-12-31", "2026-12-31");
  assert.equal(await turnOn(), true);
  assert.equal(await tell([], due, "owner"), 0);
  t.mock.timers.tick(60000);
  assert.equal(await tell([], due, "owner"), 2);
  assert.equal(await load("lib/notify").tell([], due, "owner"), 0);
  assert.equal(delivered.length, 1);
  assert.match(delivered[0].body, /Confirm amount/);
  assert.match(delivered[0].body, /Payment for School fees/);
  const appointment = { id: "dentist", title: "Dentist", date: "2026-12-31", time: "09:20", remind: "15 minutes before" };
  assert.equal(await tell([appointment], [], "owner"), 0);
  t.mock.timers.tick(5 * 60000);
  assert.equal(await tell([appointment], [], "owner"), 1);
  assert.equal(delivered[1].title, "Dentist");
  assert.equal(await load("lib/notify").tell([appointment], [], "owner"), 0);
  turnOff();
  assert.equal(await tell([], due, "another"), 0);
});

/*
 * Module: Calendar and sharing tests
 * Purpose: check consent, event identity and what survives a failed Google request.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

const item = {
  id: "dentist", title: "Dentist", date: "2027-02-17", time: "08:00", minutes: 30,
  end: null, remind: "On the day", note: "Follow up", checklist: [], budget: 30,
};
const auth = { "./google-auth": { calendarToken: async () => "test" } };
const calendar = load("lib/calendar", auth);
const share = load("lib/share", auth);
let requests;

function storage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}

beforeEach(() => {
  Object.defineProperty(globalThis, "localStorage", { value: storage(), configurable: true });
  Object.defineProperty(globalThis, "sessionStorage", { value: storage(), configurable: true });
  localStorage.setItem("anno.calendarId", "mine");
  localStorage.setItem("anno.shareCalendarId", "shared");
  requests = [];
});

function google(...responses) {
  global.fetch = async (url, init = {}) => {
    if (url.includes("/calendarList/")) return Response.json({ accessRole: "owner" });
    requests.push({ url, method: init.method, body: init.body && JSON.parse(init.body) });
    assert.ok(responses.length, "Unexpected Google request");
    const next = responses.shift();
    return typeof next === "number" ? new Response(null, { status: next }) : Response.json(next);
  };
}

test("invitation reads every year, unlinked events and the fields on the actual published copies", async () => {
  const trip = load("lib/seed").seedYear(2027).items.find(i => i.kind === "trip");
  google({ id: "full" }, { id: "hidden" });
  await share.shareItem(trip, 2027, null);
  await share.shareItem({ ...trip, shareHides: ["money", "note"] }, 2027, null);
  const [full, hidden] = requests.map(r => r.body);
  google({ items: [{ ...full, id: "full", etag: "a" }], nextPageToken: "page two" },
    { items: [
      { ...hidden, id: "hidden", etag: "b" },
      { id: "old", etag: "c", start: { dateTime: "2024-12-31T20:00:00Z" }, summary: "Earlier event",
        description: "Check this note", htmlLink: "https://example.invalid/", extendedProperties: { shared: { annoParts: "2" } } },
    ] });
  const { entries } = await share.readInvitation();
  assert.equal(entries.length, 3);
  assert.equal(entries[0].year, "2024");
  assert.equal(entries[0].link, "https://calendar.google.com/");
  assert.equal(entries[0].money, null);
  assert.equal(entries[0].notes, true);
  assert.equal(entries[1].money, true);
  assert.equal(entries[1].notes, true);
  assert.equal(entries[2].money, false);
  assert.equal(entries[2].notes, false);
  assert.equal(new URL(requests.at(-1).url).searchParams.get("pageToken"), "page two");
});

test("a changed event, different calendar or unreadable page prevents the invitation", async () => {
  const original = { id: "plan", etag: "version-one" };
  google({ items: [original] }, { items: [{ ...original, etag: "version-two" }] },
    { items: [original] }, { items: [original], nextPageToken: "more" }, 503, {});
  const reviewed = await share.readInvitation();
  const email = "test@example.invalid";
  await assert.rejects(share.addPerson(email, reviewed), /calendar changed/);
  await assert.rejects(share.addPerson(email, { ...reviewed, calendar: "elsewhere" }), /calendar changed/);
  await assert.rejects(share.addPerson(email, reviewed), /503/);
  await assert.rejects(share.readInvitation(), /verify/);
  assert.ok(requests.every(r => !r.method));
});

test("the two sharing reads wait on one Calendar prompt", { timeout: 2000 }, async () => {
  let prompts = 0;
  global.window = { google: { accounts: { oauth2: {
    initTokenClient: ({ callback }) => ({
      requestAccessToken() {
        prompts++;
        queueMicrotask(() => callback({ access_token: "calendar" }));
      },
    }),
  } } } };
  const gis = load("lib/google-auth");
  const live = load("lib/share", { "./google-auth": gis });
  google({ items: [] }, { items: [] });
  assert.equal(gis.calendarConnected(), false);
  await Promise.all([live.listPeople(), live.readSharedWithMe(2027)]);
  assert.equal(prompts, 1);
  assert.equal(gis.calendarConnected(), true);
});

test("a Calendar retry forgets the Calendar token and leaves Drive connected", async () => {
  sessionStorage.setItem("anno.token", "drive");
  let token = "expired";
  const api = load("lib/calendar", { "./google-auth": {
    calendarToken: async () => token,
    forgetCalendarToken: () => { token = "new"; },
  } });
  google(401, { items: [] });
  await api.listCalendars();
  assert.equal(token, "new");
  assert.equal(sessionStorage.getItem("anno.token"), "drive");
});

test("a different Google account cannot supply the current plan's Calendar token", async () => {
  localStorage.setItem("anno.account", JSON.stringify({ sub: "first", email: "first@example.com" }));
  global.window = { google: { accounts: { oauth2: {
    initTokenClient: ({ callback }) => ({
      requestAccessToken: () => callback({ access_token: "other" }),
    }),
  } } } };
  google({ sub: "second" });
  const gis = load("lib/google-auth");
  await assert.rejects(gis.calendarToken());
  assert.equal(gis.calendarConnected(), false);
});

test("same name, same date, two appointments and one overnight journey", async () => {
  const event = (id, start, end) => ({
    id, summary: "Dentist", start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() },
  });
  google({ items: [
    event("a", new Date(2027, 1, 17, 8), new Date(2027, 1, 17, 8, 30)),
    event("b", new Date(2027, 1, 17, 16), new Date(2027, 1, 17, 17)),
    event("c", new Date(2027, 1, 17, 23), new Date(2027, 1, 18, 1)),
  ] });
  const events = await calendar.readYearEvents([{ id: "work", name: "Work" }], 2027);
  const { fresh } = calendar.reviewPull(events, []);
  assert.deepEqual(fresh.map((c) => [c.time, c.minutes, c.end]), [
    ["08:00", 30, null], ["16:00", 60, null], ["23:00", 120, null],
  ]);
  const existing = { ...item, sourceCalendarId: "work", sourceEventId: "a" };
  assert.equal(calendar.reviewPull(events, [existing]).already.length, 1);
  const sameSlot = { ...events[0], calendarId: "home" };
  assert.equal(calendar.reviewPull([sameSlot], [existing]).fresh[0].possibleDuplicate, true);
  assert.notEqual(calendar.candidateKey(sameSlot), calendar.candidateKey(events[0]));
});

test("sync skips imports, preserves an appointment time and signals each successful write", async () => {
  google({ items: [] }, { id: "copy" }, 503);
  const results = [];
  await assert.rejects(calendar.pushYear([
    { ...item, sourceCalendarId: "work", sourceEventId: "source" },
    item, { ...item, calendarEventId: "earlier" },
  ], (done, total, saved) => results.push([done, total, saved.eventId])), /503/);
  assert.deepEqual(results, [[1, 2, "copy"]]);
  // One listing for the stamps, then the writes.
  assert.deepEqual(requests.map((r) => r.method), [undefined, "POST", "PATCH"]);
  assert.equal(requests[1].body.start.dateTime, new Date(2027, 1, 17, 8).toISOString());
  assert.equal(requests[1].body.reminders.overrides[0].minutes, 0);
});

test("Calendar and file exports respect the day boundary and reminder choice", async () => {
  google({ items: [] }, { id: "a" }, { items: [] }, { id: "b" });
  await calendar.pushItem({ ...item, time: null, remind: "3 months before" });
  await calendar.pushItem({ ...item, remind: "none" });
  assert.equal(requests[1].body.end.date, "2027-02-18");
  assert.equal(requests[1].body.reminders.overrides[0].minutes, 40320);
  assert.deepEqual(requests[3].body.reminders.overrides, []);
  let file;
  global.document = { createElement: () => ({ click() {} }) };
  URL.createObjectURL = (blob) => { file = blob; return "blob:example"; };
  calendar.downloadIcs({ ...item, remind: "15 minutes before" });
  const ics = await file.text();
  assert.match(ics, /DTSTART:\d{8}T\d{6}Z/);
  assert.match(ics, /TRIGGER:-PT15M/);
});

test("deleting an import leaves the source alone, legacy IDs only target Anno", async () => {
  google(404);
  await calendar.removeItem({ ...item, sourceCalendarId: "work", sourceEventId: "a" });
  assert.equal(requests.length, 0);
  await calendar.removeItem({ ...item, calendarEventId: "a" });
  assert.match(requests[0].url, /\/calendars\/mine\/events\/a$/);
});

test("unshare succeeds only after deletion or confirmation the event is gone", async () => {
  google(503, 403, 404, 410, 204);
  const shared = { ...item, sharedEventId: "test" };
  await assert.rejects(share.unshareItem(shared), /503/);
  await assert.rejects(share.unshareItem(shared), /403/);
  for (let i = 0; i < 3; i++) await share.unshareItem(shared);
  assert.ok(requests.every((r) => r.method === "DELETE"));
});

test("the sharing preview includes the full audience across pages, including domain grants", async () => {
  google(
    { items: [{ id: "a", role: "reader", scope: { type: "user", value: "a@example.com" } }], nextPageToken: "more" },
    { items: [
      { id: "b", role: "reader", scope: { type: "domain", value: "example.com" } },
      { id: "c", role: "owner", scope: { type: "user", value: "me@example.com" } },
    ] },
  );
  const people = await share.listPeople();
  assert.deepEqual(people.map((p) => p.email), ["a@example.com", "domain example.com"]);
});

test("a failed update never creates a second share and internal identifiers stay private", async () => {
  google(503);
  await assert.rejects(share.shareItem({
    ...item, sharedEventId: "abc", sourceCalendarId: "personal", sourceEventId: "a",
    calendarEventId: "b", related: ["other"], repeatDefaults: { note: "Private" },
  }, 2027), /503/);
  assert.equal(requests.length, 1);
  const snapshot = JSON.parse(requests[0].body.extendedProperties.shared.anno0);
  assert.equal(snapshot.note, item.note);
  assert.equal(snapshot.budget, item.budget);
  for (const key of ["sharedEventId", "calendarEventId", "sourceCalendarId", "sourceEventId", "related", "repeatDefaults"]) {
    assert.equal(key in snapshot, false);
  }
});

test("device reminders use the local day, selected lead time and completion status", () => {
  const { dueNow } = load("lib/notify");
  const allDay = { ...item, time: null };
  const week = { ...item, date: "2027-02-24", remind: "1 week before" };
  const soon = { ...item, remind: "15 minutes before" };
  const rows = [allDay, week, soon, item, { ...item, remind: "none" }, { ...item, completedAt: "done" }];
  assert.deepEqual(dueNow(rows, new Date(2027, 1, 17, 0, 1)), [allDay]);
  assert.deepEqual(dueNow(rows, new Date(2027, 1, 17, 7, 45)), [allDay, soon]);
  assert.deepEqual(dueNow(rows, new Date(2027, 1, 17, 8)), [allDay, week, soon, item]);
  assert.deepEqual(dueNow(rows, new Date(2027, 1, 17, 23, 55)), [allDay, week]);
});

test("device reminders record successful notifications once and allow retry after failure", async () => {
  const { tell } = load("lib/notify");
  const { format } = require("date-fns");
  const today = { ...item, date: format(new Date(), "yyyy-MM-dd"), time: null };
  localStorage.setItem("anno.notify", "1");
  global.window = { Notification: { permission: "granted" } };
  global.Notification = window.Notification;
  let attempt = 0;
  const serviceWorker = { getRegistration: async () => ({
    active: true,
    async showNotification() {
      if (++attempt === 1) throw new Error("Not ready");
    },
  }) };
  Object.defineProperty(globalThis, "navigator", { value: { serviceWorker }, configurable: true });
  await assert.rejects(tell([today]), /Not ready/);
  assert.equal(await tell([today]), 1);
  assert.equal(await tell([today]), 0);
  assert.equal(attempt, 2);
});

test("what the owner keeps back never reaches Google", async () => {
  google({ items: [] }, { id: "evt" });
  await share.shareItem(
    { ...item, note: "Private: told her it is a surprise", budget: 4200, spent: 1800,
      shareHides: ["money", "note"] },
    2027,
  );
  const sent = requests.at(-1).body;
  const payload = Object.entries(sent.extendedProperties.shared)
    .filter(([k]) => k.startsWith("anno") && k !== "annoYear" && k !== "annoId")
    .map(([, v]) => v)
    .join("");

  // Not merely hidden in the recipient's copy of the app: absent from the
  // request, so there is nothing on the calendar to read it back out of.
  assert.equal(sent.description, "");
  assert.doesNotMatch(payload, /surprise/);
  assert.doesNotMatch(payload, /4200/);
  assert.doesNotMatch(payload, /1800/);
  assert.doesNotMatch(payload, /currency|USD/);
  assert.match(payload, /Dentist/);
});

test("a shared plan keeps the sender's currency until the recipient confirms local amounts", async () => {
  const { destinationCosts } = load("lib/currency");
  google({ id: "event" });
  await share.shareItem({ ...item, kind: "money", budget: 4200, spent: 300 }, 2027, null, "ZAR");
  const event = requests.at(-1).body;
  google({ items: [{ id: "family", summary: "Anno shared", accessRole: "reader" }] }, { items: [event] });
  const [received] = await share.readSharedWithMe(2027);
  assert.equal(received.currency, "ZAR");
  const own = share.asMyOwn(received);
  assert.equal(await destinationCosts(own, received.currency, "USD", 2027, async () => null), null);
  const copy = await destinationCosts(own, received.currency, "USD", 2027, async () => ({ budget: 240, spent: 16 }));
  assert.equal(copy.budget, 240);
  assert.equal(copy.spent, 16);
  assert.equal(received.item.budget, 4200);
  assert.equal(own.currency, undefined);
});

test("sharing again starts with every previously held field checked", () => {
  const hidden = { ...item, shareHides: ["money"] };
  assert.deepEqual(share.heldBack([item, hidden]), ["money"]);
  assert.deepEqual(share.heldBack([hidden, { ...item, shareHides: ["note", "money"] }]), ["money", "note"]);
  assert.deepEqual(share.heldBack([item]), []);
});

test("holding back the money still shares the note", async () => {
  google({ items: [] }, { id: "evt" });
  await share.shareItem({ ...item, note: "Bring the X-rays", budget: 4200, shareHides: ["money"] }, 2027);
  const sent = requests.at(-1).body;
  assert.equal(sent.description, "Bring the X-rays");
  const payload = Object.values(sent.extendedProperties.shared).join("");
  assert.doesNotMatch(payload, /4200/);
  assert.match(payload, /X-rays/);
});

test("a shared plan whose event id was lost adopts the event instead of duplicating it", async () => {
  const orphan = { ...item, id: "wedding", sharedEventId: undefined };
  google({ items: [{ id: "already-shared" }] }, { id: "already-shared" });
  assert.equal(await share.shareItem(orphan, 2027), "already-shared");
  const [lookup, write] = requests;
  assert.match(lookup.url, /sharedExtendedProperty=annoId%3Dwedding/);
  assert.equal(write.method, "PUT");
  assert.match(write.url, /already-shared/);
});

test("a plan the shared calendar has never seen is created and stamped", async () => {
  const fresh = { ...item, id: "cape-town", sharedEventId: undefined };
  google({ items: [] }, { id: "new-shared" });
  assert.equal(await share.shareItem(fresh, 2027), "new-shared");
  const write = requests[1];
  assert.equal(write.method, "POST");
  assert.equal(write.body.extendedProperties.shared.annoId, "cape-town");
});

/* A shared plan is written by somebody else, so it is input, not data we trust. */
const SHARED = {
  id: "trip", kind: "trip", title: "Cape Town", date: "2027-03-10", end: null,
  where: null, time: null, minutes: null, category: "event", weight: "normal",
  budget: 1200, spent: 0, people: [], note: "", checklist: [], links: [],
  remind: "none", repeat: "none",
};

function theirCalendar(...events) {
  google(
    { items: [{ id: "hers", summary: calendar.SHARE_NAME, accessRole: "reader" }] },
    { items: events },
  );
}

function sharedEvent(payload) {
  const json = JSON.stringify(payload);
  assert.ok(json.length < 900, "test payload must fit one part");
  return {
    extendedProperties: {
      shared: { annoYear: "2027", annoId: payload.id, annoParts: "1", anno0: json },
    },
    creator: { email: "her@example.com" },
  };
}

test("a plan from somebody else's calendar is checked, not cast", async () => {
  theirCalendar(
    sharedEvent(SHARED),
    sharedEvent({ ...SHARED, id: "broken", title: "Bad list", checklist: "not a list" }),
    sharedEvent({ ...SHARED, id: "odd", title: "Bad kind", kind: "not-a-kind" }),
    sharedEvent({ ...SHARED, id: "money", title: "Bad money", budget: "1200" }),
    sharedEvent({ ...SHARED, id: "when", title: "Bad date", date: "the tenth" }),
  );

  const rows = await share.readSharedWithMe(2027);
  // Only the well-formed one is offered. The rest would otherwise have gone
  // into the reader's own year and from there into their Drive file.
  assert.deepEqual(rows.map((r) => r.item.title), ["Cape Town"]);
  assert.equal(rows[0].item.budget, 1200);
  assert.equal(rows[0].owner, "her@example.com");
  assert.ok(Array.isArray(rows[0].item.checklist));
});

test("a nonsense part count is refused rather than pieced together", async () => {
  theirCalendar({ extendedProperties: { shared: { annoParts: "1e9", anno0: "{}" } } });
  assert.deepEqual(await share.readSharedWithMe(2027), []);
});

test("a plan whose event id was lost adopts the event instead of duplicating it", async () => {
  const orphan = { ...item, id: "flight", calendarEventId: undefined };
  google({ items: [{ id: "already-there" }] }, { id: "already-there" });
  assert.equal(await calendar.pushItem(orphan), "already-there");
  const [lookup, write] = requests;
  assert.match(lookup.url, /privateExtendedProperty=annoItemId%3Dflight/);
  assert.equal(write.method, "PATCH");
  assert.match(write.url, /already-there/);
});

test("a plan Google has never seen is created and stamped", async () => {
  const fresh = { ...item, id: "cape-town", calendarEventId: undefined };
  google({ items: [] }, { id: "new-event" });
  assert.equal(await calendar.pushItem(fresh), "new-event");
  const write = requests[1];
  assert.equal(write.method, "POST");
  assert.equal(write.body.extendedProperties.private.annoItemId, "cape-town");
});

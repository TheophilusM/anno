/*
 * Module: Merge tests
 * Purpose: two copies of a year, both edited. The dangerous answers are the
 *          quiet ones - a deleted plan coming back, an edit overwritten - so
 *          those are what these pin down.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-18
 */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

const { mergePlans, stamp } = load("lib/merge");

function storage() {
  const data = new Map();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  };
}

beforeEach(() => {
  Object.defineProperty(globalThis, "localStorage", { value: storage(), configurable: true });
  Object.defineProperty(globalThis, "sessionStorage", { value: storage(), configurable: true });
});

const T1 = "2026-12-18T10:00:00.000Z";
const T2 = "2026-12-18T11:00:00.000Z";
const T3 = "2026-12-18T12:00:00.000Z";

const item = (id, over = {}) => ({
  id, title: id, date: "2026-12-01", kind: "routine", weight: "normal", category: "event",
  budget: 0, end: null, time: null, minutes: null, remind: "On the day", note: "",
  checklist: [], expenses: [], done: false, private: false,
  createdAt: T1, updatedAt: T1, ...over,
});

const plan = (items, over = {}) => ({
  schemaVersion: 1, year: 2026, items, updatedAt: T1, ...over,
});

const titles = (p) => p.items.map((i) => i.title).sort();

test("new plans on either device survive a merge", async () => {
  const base = plan([item("a")]);
  const mine = plan([...base.items, item("b")]);
  const latest = plan([...base.items, item("c")]);
  assert.deepEqual(titles(await mergePlans(base, mine, latest)), ["a", "b", "c"]);
});

test("two devices save a payment and a note on the same plan, then edit again", async () => {
  const { recordExpense } = load("lib/payment");
  const { hydrate } = load("lib/types");
  const trip = item("trip", { spent: 1850 });
  let remote = hydrate(plan([trip]));
  let version = "file:1";
  class YearConflict extends Error {}
  const read = async () => ({ plan: structuredClone(remote), version });
  const { openFile, saveFile, keepDraft } = load("lib/year-storage", {
    "./drive": {
      YearConflict, listYears: async () => new Map(), readYear: read, readCurrent: read,
      writeYear: async (_owner, p, v) => {
        if (v !== version) throw new YearConflict();
        remote = structuredClone(p);
        return version += "1";
      },
    },
  });
  const home = { mode: "drive", owner: "test" };
  const a = (await openFile(home, 2026)).file;
  const b = (await openFile(home, 2026)).file;
  function edit(file, patch, time) {
    file.plan = stamp(file.plan, plan([{ ...file.plan.items[0], ...patch }], { updatedAt: time }), time);
    file.dirty = true;
  }
  edit(a, recordExpense(trip, { id: "taxi", amount: 100 }, false), T2);
  edit(b, { note: "Hotel booked" }, T3);
  await saveFile(a);
  keepDraft(b);
  const resumed = (await openFile(home, 2026)).file;
  await saveFile(resumed);
  assert.equal(remote.items[0].spent, 1950);
  assert.equal(remote.items[0].note, "Hotel booked");
  edit(a, { where: "Cape Town" }, T3);
  await saveFile(a);
  assert.equal(remote.items[0].note, "Hotel booked");
  assert.equal(remote.items[0].where, "Cape Town");
  assert.equal(remote.items[0].expenses.length, 1);
});

test("equal payments with distinct ids count twice, shared entries count once", async () => {
  const { recordExpense } = load("lib/payment");
  const start = item("trip", { spent: 15, setAside: 100, expenses: [{ id: "prior", amount: 10 }] });
  const pay = (id, amount) => plan([{ ...start, ...recordExpense(start, { id, amount }, true) }]);
  const both = await mergePlans(plan([start]), pay("a", 30), pay("b", 30));
  assert.equal(both.items[0].spent, 75);
  assert.equal(both.items[0].setAside, 40);
  assert.equal(both.items[0].expenses.length, 3);
  assert.equal(await mergePlans(plan([start]), pay("a", 65), pay("b", 65)), null);
});

test("a conflicting title needs a choice, independent task edits survive either choice", async () => {
  const one = { id: "1", text: "Pay", done: false };
  const two = { id: "2", text: "Pack", done: false };
  const base = plan([item("trip", { checklist: [one, two] })]);
  const mine = plan([item("trip", { title: "mine", checklist: [{ ...one, done: true }, two], updatedAt: T2 })]);
  const latest = plan([item("trip", { title: "theirs", checklist: [one, { ...two, done: true }], updatedAt: T3 })]);
  assert.equal(await mergePlans(base, mine, latest), null);
  for (const side of ["drive", "local"]) {
    const out = await mergePlans(base, mine, latest, async clash => {
      assert.equal(clash.field, "title");
      return side;
    });
    assert.equal(out.items[0].title, side === "local" ? "mine" : "theirs");
    assert.ok(out.items[0].checklist.every(t => t.done));
  }
});

test("delete against edit asks even with different device clocks", async () => {
  const base = plan([item("b")]);
  const gone = plan([], { removed: [{ id: "b", at: T3 }] });
  const edited = plan([item("b", { title: "updated", updatedAt: T2 })]);
  assert.deepEqual(titles(await mergePlans(base, gone, base)), []);
  assert.deepEqual(titles(await mergePlans(base, base, gone)), []);
  assert.equal(await mergePlans(base, edited, gone), null);
  assert.equal(await mergePlans(base, gone, edited), null);
  assert.deepEqual((await mergePlans(base, gone, edited, async () => "drive")).removed, []);
});

test("budget and currency conflicts still require manual recovery", async () => {
  const base = plan([item("a")]);
  for (const patch of [{ budgets: [{ id: "x", month: 12 }] }, { currency: "ZWG" }]) {
    assert.equal(await mergePlans(base, { ...base, ...patch }, base), null);
  }
});

test("completing a task and changing its deadline on another device keeps both", async () => {
  const task = { id: "1", text: "Deposit", done: false };
  const copy = changes => plan([item("trip", { checklist: [{ ...task, ...changes }] })]);
  const result = await mergePlans(copy({}), copy({ done: true }), copy({ due: "2026-12-20" }));
  assert.deepEqual(result.items[0].checklist, [{ ...task, done: true, due: "2026-12-20" }]);
});

test("an expense seen by both devices survives an unrelated edit exactly once", async () => {
  const paid = { expenses: [{ id: "x", amount: 20 }], spent: 20 };
  const out = await mergePlans(plan([item("a")]), plan([item("a", paid)]), plan([item("a", { ...paid, note: "taxi" })]));
  assert.equal(out.items[0].spent, 20);
  assert.equal(out.items[0].expenses.length, 1);
});

test("cancelling a field decision leaves the draft and Drive untouched", async () => {
  class YearConflict extends Error {}
  let attempts = 0;
  const { saveFile, keepDraft } = load("lib/year-storage", {
    "./drive": {
      YearConflict,
      readCurrent: async () => ({ plan: plan([item("a", { title: "remote" })]), version: "f:2" }),
      writeYear: async () => { attempts++; throw new YearConflict(); },
    },
  });
  const file = { home: { mode: "drive", owner: "anna" }, base: plan([item("a")]),
    plan: plan([item("a", { title: "local" })]), version: "f:1", dirty: true };
  keepDraft(file);
  let asked = false;
  await assert.rejects(saveFile(file, undefined, async () => { asked = true; return null; }), YearConflict);
  assert.equal(asked, true);
  assert.equal(attempts, 1);
  assert.equal(file.dirty, true);
  assert.equal(JSON.parse(localStorage.getItem("anno.drive.anna.2026.draft")).plan.items[0].title, "local");
});

test("old drafts without a common version cannot overwrite another device", async () => {
  class YearConflict extends Error {}
  const { saveFile } = load("lib/year-storage", {
    "./drive": { YearConflict, writeYear: async () => { throw new YearConflict(); } },
  });
  const file = { home: { mode: "drive", owner: "anna" }, plan: plan([item("a")]), version: "f:1", dirty: true };
  await assert.rejects(saveFile(file), YearConflict);
  assert.equal(file.dirty, true);
});

test("stamp marks what changed and leaves the rest alone", () => {
  const before = plan([item("a"), item("b")]);
  const next = plan([item("a"), item("b", { title: "edited" })]);
  const out = stamp(before, next, T3);
  assert.equal(out.items.find((i) => i.id === "a").updatedAt, T1, "an untouched plan was restamped");
  assert.equal(out.items.find((i) => i.id === "b").updatedAt, T3);
});

test("stamp records a deletion and forgets it if the plan returns", () => {
  const before = plan([item("a"), item("b")]);
  const gone = stamp(before, plan([item("a")]), T2);
  assert.deepEqual(gone.removed, [{ id: "b", at: T2 }]);

  const back = stamp(gone, plan([item("a"), item("b")], { removed: gone.removed }), T3);
  assert.deepEqual(back.removed, []);
});

/* The merge is only worth having if a lost race actually replays through it. */
test("a save that loses the race is replayed, not refused", async () => {
  class YearConflict extends Error {}
  const writes = [];
  let first = true;
  const { openFile, saveFile } = load("lib/year-storage", {
    "./drive": {
      YearConflict,
      listYears: async () => [],
      readYear: async () => ({ plan: null, version: null }),
      readCurrent: async () => ({
        plan: plan([item("theirs", { updatedAt: T2 })], { year: 2027, updatedAt: T2 }),
        version: "file:9",
      }),
      writeYear: async (_owner, p, version) => {
        writes.push({ titles: p.items.map((i) => i.title).sort(), version });
        if (first) {
          first = false;
          throw new YearConflict();
        }
        return "file:10";
      },
    },
  });

  const { file } = await openFile({ mode: "drive", owner: "anna" }, 2027);
  file.plan = plan([item("mine", { updatedAt: T3 })], { year: 2027, updatedAt: T3 });
  file.version = "file:8";
  file.dirty = true;
  await saveFile(file);

  assert.deepEqual(writes[0], { titles: ["mine"], version: "file:8" });
  assert.deepEqual(writes[1], { titles: ["mine", "theirs"], version: "file:9" },
    "the replay should carry both copies, based on what Drive now holds");
  assert.equal(file.dirty, false);
  assert.deepEqual(file.plan.items.map((i) => i.title).sort(), ["mine", "theirs"],
    "the screen should show the merged year, not the one that lost");
});

test("a save it cannot merge is still refused", async () => {
  class YearConflict extends Error {}
  const { openFile, saveFile } = load("lib/year-storage", {
    "./drive": {
      YearConflict,
      listYears: async () => [],
      readYear: async () => ({ plan: null, version: null }),
      // A different currency: no stamp says which is right, so it must not guess.
      readCurrent: async () => ({
        plan: plan([], { year: 2027, currency: "ZWG" }),
        version: "file:9",
      }),
      writeYear: async () => { throw new YearConflict(); },
    },
  });

  const { file } = await openFile({ mode: "drive", owner: "anna" }, 2027);
  file.plan = plan([item("mine")], { year: 2027, currency: "USD" });
  file.version = "file:8";
  file.dirty = true;
  await assert.rejects(saveFile(file), YearConflict);
  assert.equal(file.dirty, true, "unsaved work must stay unsaved, not be quietly dropped");
});

test("a newer remote timestamp does not strand a saved draft or block reminder sync", async () => {
  class YearConflict extends Error {}
  const file = {
    home: { mode: "drive", owner: "anna" }, snapshots: new Map(),
    base: plan([]), plan: plan([item("mine", { updatedAt: T2 })], { updatedAt: T2 }),
    version: "file:8", dirty: true,
  };
  const { keepDraft, saveFile, verifyReminderYears } = load("lib/year-storage", {
    "./drive": {
      YearConflict,
      readCurrent: async () => ({ plan: plan([item("theirs", { updatedAt: T3 })], { updatedAt: T3 }), version: "file:9" }),
      writeYear: async (_owner, _p, version) => {
        if (version === "file:8") throw new YearConflict();
        return "file:10";
      },
      listYears: async () => new Map([[file.plan.year, [{ id: "file", version: "10" }]]]),
      revision: f => f.id + ":" + f.version,
    },
  });
  keepDraft(file);
  const stale = file.plan;
  let shown = stale;
  await saveFile(file, merged => { shown = merged; });
  assert.equal(shown, file.plan);
  await assert.rejects(verifyReminderYears(file, stale, []), /Refresh/);
  await verifyReminderYears(file, file.plan, []);
  assert.deepEqual(titles(file.plan), ["mine", "theirs"]);
});

test("an edit during conflict recovery keeps the other device's plan on the next write", async () => {
  class YearConflict extends Error {}
  const file = {
    home: { mode: "drive", owner: "anna" },
    base: plan([]), plan: plan([item("mine")]), version: "file:8", dirty: true,
  };
  const { saveFile } = load("lib/year-storage", {
    "./drive": {
      YearConflict,
      readCurrent: async () => ({ plan: plan([item("theirs")]), version: "file:9" }),
      writeYear: async (_owner, p, version) => {
        if (version === "file:8") throw new YearConflict();
        if (version === "file:9") {
          file.plan = plan([item("mine"), item("later", { updatedAt: T3 })], { updatedAt: T3 });
          return "file:10";
        }
        assert.deepEqual(titles(p), ["later", "mine", "theirs"]);
        return "file:11";
      },
    },
  });
  await saveFile(file);
  assert.equal(file.version, "file:11");
  assert.deepEqual(titles(file.plan), ["later", "mine", "theirs"]);
});

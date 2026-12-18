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

test("each copy keeps what the other never saw", () => {
  const mine = plan([item("a"), item("b")]);
  const latest = plan([item("a"), item("c")]);
  assert.deepEqual(titles(mergePlans(mine, latest)), ["a", "b", "c"]);
});

test("the later edit of the same plan wins", () => {
  const mine = plan([item("a", { title: "mine", updatedAt: T3 })]);
  const latest = plan([item("a", { title: "theirs", updatedAt: T2 })]);
  assert.equal(mergePlans(mine, latest).items[0].title, "mine");

  const older = plan([item("a", { title: "mine", updatedAt: T1 })]);
  assert.equal(mergePlans(older, latest).items[0].title, "theirs");
});

test("a tie goes to the copy already on Drive", () => {
  const mine = plan([item("a", { title: "mine", updatedAt: T2 })]);
  const latest = plan([item("a", { title: "theirs", updatedAt: T2 })]);
  assert.equal(mergePlans(mine, latest).items[0].title, "theirs");
});

test("a plan the other copy deleted does not come back", () => {
  const mine = plan([item("a"), item("b")]);
  const latest = plan([item("a")], { removed: [{ id: "b", at: T2 }] });
  assert.deepEqual(titles(mergePlans(mine, latest)), ["a"]);
});

test("a plan I deleted stays deleted", () => {
  const mine = plan([item("a")], { removed: [{ id: "b", at: T2 }] });
  const latest = plan([item("a"), item("b")]);
  assert.deepEqual(titles(mergePlans(mine, latest)), ["a"]);
});

test("editing a plan after the other copy deleted it keeps the edit", () => {
  const mine = plan([item("b", { title: "revived", updatedAt: T3 })]);
  const latest = plan([], { removed: [{ id: "b", at: T2 }] });
  assert.deepEqual(titles(mergePlans(mine, latest)), ["revived"]);
});

test("deleting after the other copy edited still deletes", () => {
  const mine = plan([], { removed: [{ id: "b", at: T3 }] });
  const latest = plan([item("b", { updatedAt: T2 })]);
  assert.deepEqual(titles(mergePlans(mine, latest)), []);
});

test("it refuses rather than guess at budgets", () => {
  const mine = plan([item("a")], { budgets: [{ id: "x", month: 12 }] });
  const latest = plan([item("a")], { budgets: [] });
  assert.equal(mergePlans(mine, latest), null);
});

test("it refuses rather than guess at the currency", () => {
  const mine = plan([item("a")], { currency: "ZWG" });
  const latest = plan([item("a")], { currency: "USD" });
  assert.equal(mergePlans(mine, latest), null);
});

test("a year written before tombstones existed still merges", () => {
  const mine = plan([item("a"), item("b")]);
  const latest = plan([item("a")]);
  assert.deepEqual(titles(mergePlans(mine, latest)), ["a", "b"]);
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
    plan: plan([item("mine", { updatedAt: T2 })], { updatedAt: T2 }),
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
    plan: plan([item("mine")]), version: "file:8", dirty: true,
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

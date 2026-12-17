/*
 * Module: persistence tests
 * Purpose: guard against losing an edit on refresh, year switch or a second device.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

beforeEach(() => {
  const data = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      get length() { return data.size; },
      key: (i) => [...data.keys()][i] ?? null,
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
      removeItem: (key) => data.delete(key),
    },
  });
});

const device = { mode: "device" };
const demo = { mode: "local" };
const anna = { mode: "drive", owner: "anna" };
const pat = { mode: "drive", owner: "pat" };

test("the last year belongs to the workspace and Google account", async () => {
  const { rememberYear, lastYear, openFile, defaultYear } = load("lib/year-storage");
  rememberYear(demo, 2029);
  rememberYear(device, 2031);
  rememberYear(anna, 2025);
  rememberYear(pat, 2028);
  assert.deepEqual([demo, device, anna, pat].map(lastYear), [2029, 2031, 2025, 2028]);
  assert.ok((await openFile(demo, defaultYear)).file.plan.items.length);
  assert.equal((await openFile(device, defaultYear)).file.plan.items.length, 0);
});

test("a local edit is durable immediately and a stale tab cannot replace it", async () => {
  const { openFile, writeLocal } = load("lib/year-storage");
  const first = (await openFile(device, 2027)).file;
  const stale = (await openFile(device, 2027)).file;
  first.plan.items.push({ id: "rent", repeat: "monthly", date: "2027-01-31", budget: 100 });
  writeLocal(first);
  assert.throws(() => writeLocal(stale), /saved somewhere else/);
  const next = (await openFile(device, 2028)).file;
  assert.equal(next.plan.items.length, 12);
  writeLocal(next);
  const reopened = (await openFile(device, 2027)).file;
  assert.equal(reopened.plan.items.length, 12);
  assert.equal(reopened.plan.items.reduce((n, i) => n + i.budget, 0), 1200);
  writeLocal(reopened);
  assert.equal((await openFile(device, 2027)).file.dirty, false);
});

test("failed saves retain the original Drive version and only the owner can resume", async () => {
  let offline = true;
  const { openFile, keepDraft, saveFile } = load("lib/year-storage", {
    "./drive": {
      // saveFile asks whether a failure was a conflict before it tries to
      // merge, so the mock has to carry the class as well as the calls.
      YearConflict: class YearConflict extends Error {},
      listYears: async () => [],
      readYear: async () => ({ plan: null, version: null }),
      writeYear: async (owner, plan, version) => {
        assert.equal(owner, "anna");
        assert.equal(version, "file:4");
        assert.equal(plan.items[0].title, "School fees");
        if (offline) throw new Error("offline");
        return "file:5";
      },
    },
  });
  const { file } = await openFile(anna, 2027);
  file.plan.items.push({ title: "School fees" });
  file.version = "file:4";
  file.dirty = true;
  keepDraft(file);
  await assert.rejects(saveFile(file), /offline/);
  assert.equal((await openFile(pat, 2027)).file.plan.items.length, 0);
  assert.equal((await openFile(anna, 2027, true)).file.plan.items.length, 0);
  const resumed = (await openFile(anna, 2027)).file;
  assert.equal(resumed.dirty, true);
  offline = false;
  await saveFile(resumed);
  assert.equal(resumed.version, "file:5");
  assert.equal(resumed.dirty, false);
  assert.equal(localStorage.length, 0);
});

test("an edit made during an upload follows it using the new version", async () => {
  const calls = [];
  const { openFile, keepDraft, saveFile } = load("lib/year-storage", {
    "./drive": {
      listYears: async () => [],
      readYear: async () => ({ plan: null, version: null }),
      writeYear: async (owner, plan, version) => {
        calls.push([plan.updatedAt, version]);
        return "file:" + calls.length;
      },
    },
  });
  const { file } = await openFile(anna, 2027);
  file.plan.updatedAt = "first";
  file.dirty = true;
  keepDraft(file);
  const pending = saveFile(file);
  file.plan = { ...file.plan, updatedAt: "second" };
  keepDraft(file);
  await pending;
  assert.deepEqual(calls, [["first", null], ["second", "file:1"]]);
  assert.equal(localStorage.length, 0);
});

test("a stale revision, a concurrent create and a replaced file all stop the write", async (t) => {
  const drive = load("lib/drive", {
    "./google-auth": { accessToken: async () => "mock", storedAccount: () => ({ sub: "anna" }) },
  });
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push(options.method || "GET");
    if (url.includes("fields=files(id,name)")) return Response.json({ files: [{ id: "folder" }] });
    if (url.includes("fields=files(id,version)")) return Response.json({ files: [{ id: "f", version: "2" }] });
    if (options.method === "PATCH") {
      assert.equal(options.headers["If-Match"], '"abc"');
      return new Response(null, { status: 412 });
    }
    return Response.json({ id: "f", version: "2" }, { headers: { ETag: '"abc"' } });
  });
  for (const version of ["f:1", null, "other:2"]) {
    await assert.rejects(drive.writeYear("anna", { year: 2027 }, version), drive.YearConflict);
  }
  await assert.rejects(drive.writeYear("pat", { year: 2027 }, "f:2"), /Sign in again/);
  assert.ok(requests.every((method) => method === "GET"));
  await assert.rejects(drive.writeYear("anna", { year: 2027 }, "f:2"), drive.YearConflict);
  assert.equal(requests.at(-1), "PATCH");
});

test("a trip and a future deadline appear across years without copying a cost", async () => {
  const { openFile, writeLocal } = load("lib/year-storage");
  const { acrossYears, monthsOf } = load("lib/year-view");
  const old = (await openFile(device, 2026)).file;
  old.plan.items.push({ id: "trip", date: "2026-12-29", end: "2027-01-04", budget: 500 });
  writeLocal(old);
  const next = await openFile(device, 2027);
  const sources = acrossYears(2027, next.others);
  const jan = monthsOf(2027, [...sources.keys()])[0];
  assert.equal(jan.continuing, 1);
  assert.equal(jan.budget, 0);
  assert.equal(sources.get(jan.active[0]), 2026);
  assert.equal(next.file.plan.items.length, 0);
  next.file.plan.items.push({ id: "fees", date: "2027-01-10", checklist: [{ due: "2026-12-15" }] });
  writeLocal(next.file);
  const reopened = await openFile(device, 2026);
  const dec = monthsOf(2026, [...acrossYears(2026, reopened.others).keys()])[11];
  assert.equal(dec.preparation[0].item.id, "fees");
  assert.equal(dec.active.length, 0);
  assert.equal((await openFile(demo, 2026)).others.length, 0);
});

test("transfer offers personal device years only and refuses unresolved edits", async () => {
  const { deviceSource, deviceYears, openFile, keepDraft, writeLocal } = load("lib/year-storage");
  writeLocal((await openFile(demo, 2028)).file);
  const { file } = await openFile(device, 2027);
  writeLocal(file);
  keepDraft({ ...file, home: anna });
  assert.deepEqual(deviceYears(), [2027]);
  assert.equal(JSON.parse(deviceSource(2027)).year, 2027);
  keepDraft(file);
  assert.throws(() => deviceSource(2027), /unsaved/);
});

test("five Drive years use one index and parallel downloads, then only changed files and the selected year", async (t) => {
  const { openFile, keepDraft } = load("lib/year-storage", {
    "./google-auth": { accessToken: async () => "mock", storedAccount: () => ({ sub: "anna" }) },
  });
  const years = [2029, 2028, 2027, 2026, 2025];
  const files = years.map((year) => ({ name: `anno-${year}.json`, id: String(year), version: "1" }));
  let active = 0, peak = 0, listings = 0;
  const reads = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.includes("fields=files(id,name)")) return Response.json({ files: [{ id: "folder" }] });
    if (url.includes("nextPageToken,files")) {
      listings++;
      return Response.json({ files });
    }
    const year = Number(new URL(url).pathname.split("/").pop());
    assert.ok(years.includes(year));
    reads.push(year);
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setImmediate(resolve));
    active--;
    return Response.json({ year, items: [{ id: "visit" + year, date: year + "-08-01" }] });
  });
  const first = await openFile(anna, 2027);
  assert.equal(listings, 1);
  assert.equal(peak, 5);
  assert.deepEqual(first.others.map((p) => p.year), [2029, 2028, 2026, 2025]);
  reads.length = 0;
  const second = await openFile(anna, 2028, false, first.file);
  assert.deepEqual(reads, [2028]);
  assert.equal(listings, 2);
  reads.length = 0;
  files[0].version = "2";
  keepDraft({ home: anna, version: "2025:1", plan: { year: 2025, items: [{ id: "draft" }] } });
  const third = await openFile(anna, 2026, false, second.file);
  assert.deepEqual(reads.sort(), [2026, 2029]);
  assert.equal(third.others.find((p) => p.year === 2025).items[0].id, "draft");
  assert.equal(third.incomplete, true);
  reads.length = 0;
  await openFile(anna, 2026, false, third.file);
  assert.deepEqual(reads.sort(), [2026, 2027, 2028, 2029]);
});

test("a paged Drive index keeps duplicate detection and rejects wrong-year files", async (t) => {
  const drive = load("lib/drive", {
    "./google-auth": { accessToken: async () => "mock", storedAccount: () => ({ sub: "anna" }) },
  });
  const file = { name: "anno-2027.json", id: "one", version: "1" };
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.includes("fields=files(id,name)")) return Response.json({ files: [{ id: "folder" }] });
    if (url.includes("alt=media")) return Response.json({ year: 2025 });
    if (url.includes("pageToken=more")) return Response.json({ files: [
      { ...file, id: "two" }, { ...file, id: "three", name: "anno-2028.json" },
    ] });
    return Response.json({ files: [file, { name: "notes" }], nextPageToken: "more" });
  });
  const index = await drive.listYears("anna");
  assert.equal(index.size, 2);
  await assert.rejects(drive.readYear("anna", 2027, index), /several copies/);
  await assert.rejects(drive.readYear("anna", 2028, index), /Check the year/);
});

test("earlier repeat sources must load, future failures warn and a draft opens offline", async () => {
  let offline = false;
  const { openFile, keepDraft } = load("lib/year-storage", {
    "./drive": {
      listYears: async () => {
        if (offline) throw new Error("offline");
        return new Map([[2026, []], [2027, []]]);
      },
      readYear: async (owner, year) => {
        if (year === 2027) throw new Error("failed year");
        return { plan: { year, items: [] }, version: "1" };
      },
    },
  });
  assert.equal((await openFile(anna, 2026)).incomplete, true);
  await assert.rejects(openFile(anna, 2028), /failed year/);
  keepDraft({ home: anna, version: "1", plan: { year: 2028, items: [] } });
  offline = true;
  const result = await openFile(anna, 2028);
  assert.equal(result.incomplete, true);
  assert.equal(result.file.dirty, true);
});

test("undo a cross-year move only when both saved files still match", async () => {
  const { openFile, writeLocal, restoreMove } = load("lib/year-storage");
  const source = (await openFile(device, 2027)).file;
  const destination = (await openFile(device, 2028)).file;
  const original = { ...source.plan, items: [{ id: "trip", date: "2027-12-15" }] };
  const before = destination.plan;
  destination.plan = { ...before, items: [{ id: "trip", date: "2028-01-10" }] };
  writeLocal(source);
  writeLocal(destination);
  await assert.rejects(restoreMove(destination, original, "wrong", before, () => {}), /saved somewhere else/);
  await assert.rejects(restoreMove({ ...destination, version: "wrong" }, original, source.version, before, () => {}), /saved somewhere else/);
  assert.equal((await openFile(device, 2027)).file.plan.items.length, 0);
  await restoreMove(destination, original, source.version, before, () => {});
  assert.equal((await openFile(device, 2027)).file.plan.items[0].date, "2027-12-15");
  assert.equal((await openFile(device, 2028)).file.plan.items.length, 0);
});

test("a cross-currency series waits for one amount per repeat, including later revisions", async () => {
  const { openFile, writeLocal } = load("lib/year-storage");
  const { seedYear } = load("lib/seed");
  const source = (await openFile(device, 2027)).file;
  const trip = { ...seedYear(2027).items.find(i => i.kind === "trip"), date: "2027-12-15",
    end: null, paymentDue: null, repeat: "monthly", budget: 4200, spent: 60,
    estimates: [{ id: "flight", amount: 1000, label: "Flight" }] };
  source.plan.items = [trip];
  source.plan.currency = "USD";
  writeLocal(source);
  localStorage.setItem("anno.device.2028", JSON.stringify({ year: 2028, items: [], currency: "ZAR" }));
  const waiting = await openFile(device, 2028);
  assert.ok(waiting.deferred);
  assert.equal(waiting.file.dirty, false);
  assert.equal(waiting.file.plan.items.length, 0);
  let calls = 0;
  const approved = await openFile(device, 2028, false, source, async request => {
    calls++;
    assert.deepEqual([request.from, request.to, request.count], ["USD", "ZAR", 12]);
    assert.deepEqual(request.fields.map(f => f.amount), [4200, 1000]);
    return { budget: 72000, estimate0: 17200 };
  });
  assert.equal(calls, 1);
  assert.equal(approved.file.plan.items.length, 12);
  assert.ok(approved.file.plan.items.every(i => i.budget === 72000 && i.estimates[0].amount === 17200 && i.spent === 0));
  writeLocal(approved.file);
  assert.equal((await openFile(device, 2028)).deferred, false);
  trip.budget = 4500;
  trip.seriesChangedAt = "2027-12-20";
  writeLocal(source);
  const later = await openFile(device, 2028, false, source, async () => null);
  assert.ok(later.deferred);
  assert.equal(later.file.dirty, false);
  assert.equal(later.file.plan.items[0].budget, 72000);
  const revised = await openFile(device, 2028, false, source, async () => ({ budget: 81000 }));
  assert.ok(revised.file.plan.items.every(i => i.budget === 81000 && i.estimates[0].amount === 17200));
});

test("new years inherit the active currency and free repeats never need a rate", async () => {
  const { openFile, writeLocal } = load("lib/year-storage");
  const first = (await openFile(device, 2027)).file;
  first.plan.currency = "ZAR";
  first.plan.items = [{ id: "anniversary", date: "2027-08-01", repeat: "yearly", budget: 0, spent: 0 }];
  writeLocal(first);
  assert.equal((await openFile(device, 2028, false, first)).file.plan.currency, "ZAR");
  localStorage.setItem("anno.device.2028", JSON.stringify({ year: 2028, items: [], currency: "GBP" }));
  const next = await openFile(device, 2028, false, first, async () => assert.fail());
  assert.equal(next.file.plan.items.length, 1);
  assert.equal(next.file.plan.currency, "GBP");
});

test("moving between currencies preserves expense history and requires explicit destination amounts", async () => {
  const { destinationCosts } = load("lib/currency");
  const item = { budget: 100, spent: 35, setAside: 40, estimates: [{ label: "Hotel", amount: 100 }],
    expenses: [{ id: "e", label: "Deposit", amount: 30, fromSavings: 20 }] };
  const move = ask => destinationCosts(item, "USD", "ZAR", 2028, ask);
  assert.equal(await move(async () => null), null);
  assert.equal(await destinationCosts(item, "USD", "USD", 2028), item);
  const amounts = { budget: 1750, expense0: 525.10, used0: 350, spent: 87.55, saved: 700, estimate0: 1740 };
  await assert.rejects(move(async () => ({ budget: 1750 })), /each amount/);
  await assert.rejects(move(async () => ({ ...amounts, used0: 600 })), /cannot exceed/);
  const moved = await move(async () => amounts);
  assert.deepEqual([moved.budget, moved.spent, moved.setAside, moved.estimates[0].amount], [1750, 612.65, 700, 1740]);
  assert.deepEqual(moved.expenses[0], { id: "e", label: "Deposit", amount: 525.10, fromSavings: 350 });
  assert.equal(item.spent, 35);
});

test("deferring one yearly repeat preserves accepted amounts on the next load", async () => {
  const { openFile, writeLocal } = load("lib/year-storage");
  const source = (await openFile(device, 2027)).file;
  source.plan.items = ["Trip", "Renewal"].map(title => ({
    id: title, title, date: "2027-05-01", repeat: "yearly", budget: 150, spent: 0,
  }));
  writeLocal(source);
  localStorage.setItem("anno.device.2028", JSON.stringify({ year: 2028, items: [], currency: "ZAR" }));
  const first = await openFile(device, 2028, false, source, async ({ title }) => title === "Trip" ? { budget: 2800 } : null);
  assert.ok(first.deferred);
  assert.deepEqual(first.file.plan.items.map(i => i.budget), [2800]);
  writeLocal(first.file);
  const next = await openFile(device, 2028, false, source, async ({ title }) => {
    assert.equal(title, "Renewal");
    return { budget: 2400 };
  });
  assert.equal(next.deferred, false);
  assert.deepEqual(next.file.plan.items.map(i => i.budget), [2800, 2400]);
});

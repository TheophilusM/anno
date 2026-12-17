const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

function setup(t, respond) {
  const drive = load("lib/drive", {
    "./google-auth": { accessToken: async () => "mock", storedAccount: () => ({ sub: "anna" }) },
  });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.cache, "no-store");
    assert.equal(options.headers.Authorization, "Bearer mock");
    return Response.json(respond(new URL(url), options));
  });
  return drive;
}

const current = { id: "file", version: "4", headRevisionId: "head" };
const recent = { id: "2", modifiedTime: "2026-12-15T12:00:00Z" };

test("history lists all pages newest first without retaining anything or offering the head", async (t) => {
  const drive = setup(t, (url, options) => {
    assert.equal(options.method, undefined);
    if (!url.pathname.endsWith("/revisions")) return current;
    if (url.searchParams.get("pageToken") === "page+2") return { revisions: [recent, { id: "head" }] };
    return { revisions: [{ id: "1", modifiedTime: "2026-11-01T12:00:00Z" }], nextPageToken: "page+2" };
  });
  assert.deepEqual((await drive.listRevisions("anna", "file:4")).map((r) => r.id), ["2", "1"]);
  await assert.rejects(drive.listRevisions("anna", "file:3"), drive.YearConflict);
  await assert.rejects(drive.listRevisions("pat", "file:4"), /Sign in/);
});

test("only the chosen revision is retained and content is validated separately", async (t) => {
  let kept = false;
  const drive = setup(t, (url, options) => {
    if (url.pathname.endsWith("/file")) return { ...current, version: kept ? "5" : "4" };
    assert.ok(url.pathname.endsWith("/file/revisions/2"));
    if (options.method === "PATCH") {
      assert.equal(kept, false);
      assert.deepEqual(JSON.parse(options.body), { keepForever: true });
      kept = true;
      return { keepForever: true };
    }
    assert.equal(kept, true);
    assert.equal(url.searchParams.get("alt"), "media");
    return { year: 2026 };
  });
  const result = await drive.readRevision("anna", "file:4", recent);
  assert.equal(result.version, "file:5");
  const { parseBackup } = load("lib/backup");
  assert.throws(() => parseBackup(result.text, { year: 2027 }));
  assert.deepEqual(await drive.readRevision("anna", "file:5", { ...recent, keepForever: true }), result);
});

test("a new head while retaining a revision stops recovery", async (t) => {
  let changed = false;
  const drive = setup(t, (url, options) => {
    if (options.method === "PATCH") {
      changed = true;
      return { keepForever: true };
    }
    assert.ok(url.pathname.endsWith("/file"));
    return changed ? { ...current, version: "5", headRevisionId: "new" } : current;
  });
  await assert.rejects(drive.readRevision("anna", "file:4", { id: "head" }), drive.YearConflict);
  await assert.rejects(drive.readRevision("anna", "file:4", recent), drive.YearConflict);
});

/*
 * Module: Assistant turn tests
 * Purpose: every way a turn can end has to leave something on screen. A turn
 *          that answers with nothing is the bug these exist to catch.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-18
 */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

const { ask } = load("lib/gemini");

const text = (t) => ({ candidates: [{ content: { parts: [{ text: t }] } }] });
const call = (name, args = {}) => ({
  candidates: [{ content: { parts: [{ functionCall: { name, args } }] } }],
});

let queued;
beforeEach(() => {
  queued = [];
  global.fetch = async () => {
    assert.ok(queued.length, "Gemini was asked more times than the test allowed");
    const next = queued.shift();
    if (typeof next === "number") return new Response(JSON.stringify({ error: { message: "nope" } }), { status: next });
    if (next instanceof Error) throw next;
    return Response.json(next);
  };
});

const turn = (over = {}) => ({
  apiKey: "k", year: 2027, items: [], history: [], said: "hello", ...over,
});

const ran = async () => ({ ok: true, detail: "did it" });

test("Gemini gets the attached picture for this message and only the listed plan fields", async () => {
  const requests = [];
  global.fetch = async (_, init) => {
    requests.push(JSON.parse(init.body));
    return Response.json(text("Received"));
  };
  const items = Array.from({ length: 61 }, (_, i) => ({
    id: "id" + i, kind: "trip", date: "2027-03-01", title: "Trip " + i, note: "Hidden note", budget: 123456,
  }));
  const file = { mime: "image/png", data: "cGljdHVyZQ==" };
  await ask(turn({ items, files: [file] }), ran);
  await ask(turn({ history: [{ role: "user", text: "hello" }] }), ran);
  const prompt = requests[0].systemInstruction.parts[0].text;
  assert.match(prompt, /id59 \| 2027-03-01 \| trip \| Trip 59/);
  assert.doesNotMatch(prompt, /Trip 60|Hidden note|123456/);
  assert.deepEqual(requests[0].contents.at(-1).parts.at(-1).inlineData, { mimeType: file.mime, data: file.data });
  assert.doesNotMatch(JSON.stringify(requests[1]), /inlineData|cGljdHVyZQ/);
});

test("a plain answer comes back as itself", async () => {
  queued = [text("Moved it to the 5th.")];
  const out = await ask(turn(), ran);
  assert.equal(out.say, "Moved it to the 5th.");
});

test("a tool call then an answer keeps the answer", async () => {
  queued = [call("update_item"), text("Done, moved to the 5th.")];
  const out = await ask(turn(), ran);
  assert.equal(out.say, "Done, moved to the 5th.");
  assert.equal(out.calls.length, 1);
});

test("a silent model still says something", async () => {
  queued = [{ candidates: [{ content: { parts: [] } }] }];
  const out = await ask(turn(), ran);
  assert.ok(out.say.trim().length, "an empty answer renders as an empty bubble");
});

test("a tool that fails without a reason still says something", async () => {
  queued = [call("update_item")];
  const out = await ask(turn(), async () => ({ ok: false }));
  assert.ok(out.say && out.say.trim().length, "a reasonless refusal renders as nothing at all");
});

test("a tool that fails with a reason gives that reason", async () => {
  queued = [call("update_item")];
  const out = await ask(turn(), async () => ({ ok: false, detail: "No item with id 7." }));
  assert.equal(out.say, "No item with id 7.");
});

test("a model that only ever calls tools still reports back", async () => {
  queued = [call("create_item"), call("create_item"), call("create_item")];
  const out = await ask(turn(), ran);
  assert.ok(out.say.trim().length, "two rounds of tools and no words is a blank reply");
});

test("a refused key is explained, not swallowed", async () => {
  queued = [403];
  await assert.rejects(ask(turn(), ran), (e) => {
    assert.ok(e.message && e.message.trim().length, "an error with no message shows nothing");
    return true;
  });
});

test("a stall is explained, not swallowed", async () => {
  const timedOut = new DOMException("signal timed out", "TimeoutError");
  queued = [timedOut];
  await assert.rejects(ask(turn(), ran), (e) => {
    assert.match(e.message, /time/i);
    return true;
  });
});

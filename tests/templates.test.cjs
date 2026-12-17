const { test } = require("node:test");
const assert = require("node:assert/strict");
const { templates, preparation } = require("./load.cjs")("lib/templates");

test("each template has dated preparation and a cost breakdown", () => {
  assert.equal(templates.length, 7);
  for (const template of templates) {
    const tasks = preparation(template.tasks, "2027-01-01");
    assert.ok(tasks.length && template.costs.length);
    assert.ok(tasks.every((t) => t.due.startsWith("2026-") && !t.done));
  }
});

test("a blank template task is omitted and Someday has no deadline", () => {
  const tasks = [["  ", 2], ["Book travel", 1]];
  assert.deepEqual(preparation(tasks, "2028-03-01").map((t) => t.due), ["2028-02-29"]);
  assert.equal(preparation(tasks, "")[0].due, null);
});

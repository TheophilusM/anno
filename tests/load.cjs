/*
 * Module: test loader
 * Purpose: exercise the app's TypeScript with Node's test runner and stub Google at the module boundary.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * This is why typescript is pinned below 7. The 7.0 package is the native
 * port and ships no JS compiler API at all - it exports version and nothing
 * else - so transpileModule and the ScriptTarget enum below are both gone.
 * Moving up means transpiling these with esbuild or swc instead, since
 * Node's own type stripping removes types without converting the modules to
 * CommonJS, which is what the mocking underneath depends on. That is a
 * change to the harness rather than a version bump, and 5.9 type-checks the
 * same code, so it waits for a reason better than the number going up.
 */
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

module.exports = function load(entry, mocks = {}) {
  const root = path.resolve(__dirname, "../src");
  const cache = new Map();
  function read(file) {
    if (cache.has(file)) return cache.get(file);
    const filename = file + (fs.existsSync(file + ".ts") ? ".ts" : ".tsx");
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      fileName: filename,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    });
    const exports = {};
    cache.set(file, exports);
    function resolve(name) {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      if (name.startsWith("@/")) return read(path.resolve(root, name.slice(2)));
      if (name.startsWith(".")) return read(path.resolve(path.dirname(file), name));
      return require(name);
    }
    new Function("exports", "require", outputText)(exports, resolve);
    return exports;
  }
  return read(path.resolve(root, entry));
};

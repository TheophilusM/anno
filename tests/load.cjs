/*
 * Module: test loader
 * Purpose: exercise the app's TypeScript with Node's test runner and stub Google at the module boundary.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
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

import assert from "node:assert/strict";
import path from "node:path";
import { after, test } from "node:test";
import { Configuration, DEFAULT_DIR } from "../src/core/config.js";
import { FrontrunError } from "../src/core/log.js";
import { cleanup, fixture } from "./helpers.js";

after(cleanup);

/**
 * @param {Record<string, string>} files
 * @param {NodeJS.ProcessEnv} [env]
 */
function load(files, env = {}) {
  const root = fixture(files, { commit: false });
  return Configuration.load({ root, env });
}

/**
 * @param {() => unknown} fn
 * @param {string} message
 */
function fails(fn, message) {
  assert.throws(fn, (error) => error instanceof FrontrunError && error.message === message);
}

test("has defaults", () => {
  const config = load({});
  assert.equal(config.dir, DEFAULT_DIR);
  assert.equal(config.file, "frontrun.config.json");
  assert.equal(config.records(), true);
  assert.equal(config.failedRuns, 1);
  assert.equal(config.framework, undefined);
  assert.equal(config.only, undefined);
  assert.ok(config.ignored("README.md"));
  assert.ok(config.ignored("docs/guide/index.html"));
  assert.ok(config.ignored("node_modules/.cache/frontrun/history.json"));
  assert.ok(!config.ignored("src/a.js"));
  assert.ok(config.fullRunFile("package-lock.json"));
  assert.ok(config.fullRunFile("tsconfig.build.json"));
  assert.ok(config.fullRunFile("vitest.config.ts"));
  assert.ok(config.fullRunFile("frontrun.config.json"));
  assert.ok(!config.fullRunFile("src/package.json"));
  assert.ok(config.testFile("src/a.test.ts", "vitest"));
  assert.ok(config.testFile("src/__tests__/a.js", "jest"));
  assert.ok(!config.testFile("src/__tests__/a.js", "mocha"));
  assert.ok(!config.testFile("src/a.test.ts"));
});

test("reads frontrun.config.json", () => {
  const config = load({
    "frontrun.config.json": JSON.stringify({ dir: "tmp/fr", record: false, failed_runs: 3, ignore: "*.txt", full_run: ["Makefile"], framework: "mocha", test_files: ["spec/**/*.js"] }),
    "spec/a.js": "",
    "tmp/fr/spec/b.js": "",
  });
  assert.equal(config.dataPath, path.join(config.root, "tmp/fr"));
  assert.equal(config.relativeDir, "tmp/fr");
  assert.equal(config.records(), false);
  assert.equal(config.failedRuns, 3);
  assert.ok(config.ignored("a.txt"));
  assert.ok(!config.ignored("a.md"));
  assert.ok(config.fullRunFile("Makefile"));
  assert.ok(!config.fullRunFile("package.json"));
  assert.equal(config.framework, "mocha");
  assert.ok(config.testFile("spec/a.js", "vitest"));
  assert.deepEqual(config.existingTestFiles(), ["spec/a.js"]);
  assert.equal(config.detectFramework("jest"), "mocha");
});

test("null resets the framework and test files", () => {
  const config = load({ "frontrun.config.json": JSON.stringify({ framework: null, test_files: null }) });
  assert.equal(config.framework, undefined);
  assert.ok(config.testFile("a.test.js", "mocha"));
});

test("reads a named configuration file", () => {
  const root = fixture({ "ci/frontrun.json": JSON.stringify({ failed_runs: 2 }) }, { commit: false });
  const config = Configuration.load({ root, env: { FRONTRUN_CONFIG: "ci/frontrun.json" } });
  assert.equal(config.file, "ci/frontrun.json");
  assert.equal(config.failedRuns, 2);
  assert.ok(config.fullRunFile("ci/frontrun.json"));
  fails(() => Configuration.load({ root, env: { FRONTRUN_CONFIG: "missing.json" } }), "missing.json does not exist.");
});

test("keeps a data directory outside the root absolute", () => {
  const config = load({}, { FRONTRUN_DIR: "/tmp/frontrun-elsewhere" });
  assert.equal(config.dataPath, path.resolve(config.root, "/tmp/frontrun-elsewhere"));
  assert.equal(config.relativeDir, undefined);
  assert.ok(!config.ignored("tmp/frontrun-elsewhere/x"));
  assert.equal(config.relative("/elsewhere/a.js"), undefined);
  assert.equal(config.relative(undefined), undefined);
  assert.equal(config.relative(config.root), undefined);
});

test("reads the environment", () => {
  const config = load({}, { FRONTRUN: "off", FRONTRUN_RECORD: "yes", FRONTRUN_DIR: "x", FRONTRUN_FAILED_RUNS: " 4 ", FRONTRUN_ONLY: "affected" });
  assert.equal(config.enabled, false);
  assert.equal(config.records(), false);
  assert.equal(config.dir, "x");
  assert.equal(config.failedRuns, 4);
  assert.equal(config.only, "affected");
  assert.equal(load({}, { FRONTRUN: "", FRONTRUN_RECORD: "0" }).records(), false);
  assert.equal(load({}, { FRONTRUN_RECORD: "TRUE" }).record, true);
});

test("rejects invalid settings", () => {
  fails(() => load({ "frontrun.config.json": "{" }), "frontrun.config.json is not valid JSON: Expected property name or '}' in JSON at position 1 (line 1 column 2).");
  fails(() => load({ "frontrun.config.json": "[]" }), "frontrun.config.json must be an object.");
  fails(() => load({ "frontrun.config.json": JSON.stringify({ colour: 1 }) }), "frontrun.config.json has an unknown key colour.");
  fails(() => load({ "frontrun.config.json": JSON.stringify({ dir: "" }) }), "dir must be a path.");
  fails(() => load({ "frontrun.config.json": JSON.stringify({ record: "maybe" }) }), 'record must be 1 or 0, not "maybe".');
  fails(() => load({ "frontrun.config.json": JSON.stringify({ failed_runs: 0 }) }), "failed_runs must be a whole number of at least 1, not 0.");
  fails(() => load({ "frontrun.config.json": JSON.stringify({ failed_runs: 1.5 }) }), "failed_runs must be a whole number of at least 1, not 1.5.");
  fails(() => load({ "frontrun.config.json": JSON.stringify({ ignore: [1] }) }), "ignore must be a list of globs.");
  fails(() => load({ "frontrun.config.json": JSON.stringify({ full_run: ["{a"] }) }), "full_run has an invalid glob: {a has an unclosed brace.");
  fails(() => load({ "frontrun.config.json": JSON.stringify({ framework: "ava" }) }), 'framework must be vitest, jest, mocha, not "ava".');
  fails(() => load({}, { FRONTRUN: "maybe" }), 'FRONTRUN must be 1 or 0, not "maybe".');
  fails(() => load({}, { FRONTRUN_FAILED_RUNS: "x" }), 'failed_runs must be a whole number of at least 1, not "x".');
  fails(() => load({}, { FRONTRUN_ONLY: "all" }), 'FRONTRUN_ONLY must be likely or affected, not "all".');
  fails(() => new Configuration().apply(null), "the configuration must be an object.");
});

test("detects the framework from package.json", () => {
  assert.equal(load({ "package.json": JSON.stringify({ devDependencies: { mocha: "1" } }) }).detectFramework(), "mocha");
  assert.equal(load({ "package.json": JSON.stringify({ dependencies: { jest: "1" } }) }).detectFramework(), "jest");
  assert.equal(load({ "package.json": JSON.stringify({ devDependencies: { jest: "1", vitest: "1" } }) }).detectFramework(), "vitest");
  assert.equal(load({ "package.json": JSON.stringify({ devDependencies: { jest: "1" } }) }).detectFramework("vitest"), "vitest");
  assert.equal(load({ "package.json": JSON.stringify({ devDependencies: { jest: "1" } }) }).detectFramework("ava"), "jest");
  assert.equal(load({ "package.json": JSON.stringify({}) }).detectFramework(), undefined);
  assert.equal(load({}).detectFramework(), undefined);
});

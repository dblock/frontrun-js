import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, describe, test } from "node:test";
import { BAD_CONFIG, cleanup, commitAll, data, fixture, ROOT, runTests, write } from "../helpers.js";
import setup from "./jest.js";
import { scenario } from "./scenario.js";

after(cleanup);

const JEST_MAJOR = Number(JSON.parse(readFileSync(path.join(ROOT, "node_modules", "jest", "package.json"), "utf8")).version.split(".")[0]);

scenario("jest", setup);

describe("jest", { concurrency: false }, () => {
  const dir = fixture(
    {
      "package.json": "{}",
      "jest.config.js": 'const frontrun = require("frontrun/jest").default;\nmodule.exports = frontrun(async () => ({ testEnvironment: "node", reporters: ["default", "<rootDir>/reporter.cjs"] }));\n',
      "reporter.cjs": 'module.exports = class {\n  onRunComplete() {\n    console.error("custom reporter ran.");\n  }\n};\n',
      "src/math.js": "module.exports = { add: (a, b) => a + b };\n",
      "test/add.test.js": 'const { add } = require("../src/math.js");\ntest("adds", () => {\n  expect(add(1, 2)).toBe(3);\n});\ntest.skip("skips", () => {});\n',
      "test/other.test.js": 'test("other", () => {\n  expect(1).toBe(1);\n});\n',
    },
    { link: ["jest"] },
  );
  /**
   * @param {string[]} args
   * @param {NodeJS.ProcessEnv} [env]
   */
  const run = (args, env) => runTests(setup.command, dir, args, env);

  test("does not record while Jest's V8 coverage is on", () => {
    const result = run(["--coverage", "--coverageProvider=v8"]);
    assert.equal(result.status, 0, result.output);
    assert.match(result.stderr, /frontrun: Jest's V8 coverage is on, so no coverage is recorded\./);
    assert.equal(data(dir).baseline, undefined);
    assert.deepEqual(Object.keys(data(dir).history).sort(), ["test/add.test.js > adds", "test/other.test.js > other"]);
  });

  test("does not record a partial run", () => {
    // Jest 27 has no shards, and runs everything.
    if (JEST_MAJOR >= 28) {
      const sharded = run(["--shard=1/1"]);
      assert.equal(sharded.status, 0, sharded.output);
      assert.equal(data(dir).baseline, undefined);
    }
    const named = run(["-t", "adds"]);
    assert.equal(named.status, 0, named.output);
    assert.equal(data(dir).baseline, undefined);
    assert.equal(data(dir).history["test/other.test.js > other"].passed.length, JEST_MAJOR >= 28 ? 2 : 1);
  });

  test("does not record a run with only", () => {
    write(dir, { "test/focused.test.js": 'test.only("focused", () => {});\ntest("excluded", () => {});\n' });
    commitAll(dir);
    const result = run([]);
    assert.equal(result.status, 0, result.output);
    assert.equal(data(dir).baseline, undefined);
    write(dir, { "test/focused.test.js": 'test("focused", () => {});\n' });
    commitAll(dir);
  });

  test("records a full run with a configuration function and other reporters", () => {
    const result = run([]);
    assert.equal(result.status, 0, result.output);
    assert.deepEqual(Object.keys(data(dir).coverage).sort(), ["test/add.test.js > adds", "test/focused.test.js > focused", "test/other.test.js > other"]);
    assert.match(result.stderr, /custom reporter ran\./);
    // Jest fails --onlyFailures when nothing failed, after Frontrun's sequencer asked for the failures.
    const failures = run(["--onlyFailures"]);
    assert.match(failures.output, /No failed test found\./);
  });

  test("keeps Jest's order when the configuration is invalid", () => {
    write(dir, BAD_CONFIG);
    const result = run([]);
    assert.equal(result.status, 0, result.output);
    assert.match(result.stderr, /frontrun: frontrun\.config\.json must be an object\. Keeping Jest's order\./);
  });
});

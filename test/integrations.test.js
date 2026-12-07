import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, describe, test } from "node:test";
import { cleanup, commitAll, data, fixture, ROOT, runTests, write } from "./helpers.js";

after(cleanup);

const BAD_CONFIG = { "frontrun.config.json": "[]" };
const VITEST_MAJOR = Number(JSON.parse(readFileSync(path.join(ROOT, "node_modules", "vitest", "package.json"), "utf8")).version.split(".")[0]);

describe("jest", { concurrency: false }, () => {
  const dir = fixture(
    {
      "package.json": "{}",
      "jest.config.js": 'const frontrun = require("frontrun/jest").default;\nmodule.exports = frontrun(async () => ({ testEnvironment: "node", reporters: ["summary"] }));\n',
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
  const run = (args, env) => runTests("jest", dir, args, env);

  test("does not record while Jest's V8 coverage is on", () => {
    const result = run(["--coverage", "--coverageProvider=v8"]);
    assert.equal(result.status, 0, result.output);
    assert.match(result.stderr, /frontrun: Jest's V8 coverage is on, so no coverage is recorded\./);
    assert.equal(data(dir).baseline, undefined);
    assert.deepEqual(Object.keys(data(dir).history).sort(), ["test/add.test.js > adds", "test/other.test.js > other"]);
  });

  test("does not record a partial run", () => {
    const sharded = run(["--shard=1/1"]);
    assert.equal(sharded.status, 0, sharded.output);
    assert.equal(data(dir).baseline, undefined);
    const named = run(["-t", "adds"]);
    assert.equal(named.status, 0, named.output);
    assert.equal(data(dir).baseline, undefined);
    assert.equal(data(dir).history["test/other.test.js > other"].passed.length, 2);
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

describe("vitest", { concurrency: false }, () => {
  const dir = fixture(
    {
      "package.json": JSON.stringify({ type: "module" }),
      "vitest.config.js": [
        'import frontrun from "frontrun/vitest";',
        'import { BaseSequencer } from "vitest/node";',
        "class Sequencer extends BaseSequencer {",
        "  async sort(files) {",
        '    process.stderr.write("custom sequencer\\n");',
        "    return super.sort(files);",
        "  }",
        "}",
        "export default { plugins: [frontrun()], test: { sequence: { sequencer: Sequencer } } };",
        "",
      ].join("\n"),
      "src/math.ts": "export const add = (a: number, b: number): number => a + b;\n",
      "test/add.test.ts": 'import { expect, test } from "vitest";\nimport { add } from "../src/math.ts";\ntest("adds", () => {\n  expect(add(1, 2)).toBe(3);\n});\ntest.skip("skips", () => {});\n',
      "test/other.test.js": 'import { expect, test } from "vitest";\ntest("other", () => {\n  expect(1).toBe(1);\n});\n',
    },
    { link: ["vitest"] },
  );
  /** @param {string[]} args */
  const run = (args) => runTests("vitest", dir, args);

  test("does not record a partial run", () => {
    const named = run(["-t", "adds"]);
    assert.equal(named.status, 0, named.output);
    assert.match(named.stderr, /custom sequencer/);
    assert.equal(data(dir).baseline, undefined);
    assert.deepEqual(Object.keys(data(dir).history), ["test/add.test.ts > adds"]);
  });

  // On Windows CI, Vitest reports that it cannot find the file of a file:line location; -t covers partial runs there.
  test("does not record a run of a location", { skip: process.platform === "win32" && "Vitest does not find the location on Windows CI" }, () => {
    const located = run(["test/add.test.ts:3"]);
    assert.equal(located.status, 0, located.output);
    assert.equal(data(dir).baseline, undefined);
  });

  test("does not record a run with only", { skip: VITEST_MAJOR < 5 && "Vitest 3 and 4 do not report .only" }, () => {
    write(dir, { "test/other.test.js": 'import { expect, test } from "vitest";\ntest.only("other", () => {\n  expect(1).toBe(1);\n});\ntest("excluded", () => {});\n' });
    commitAll(dir);
    const result = run(["--allowOnly"]);
    assert.equal(result.status, 0, result.output);
    assert.equal(data(dir).baseline, undefined);
  });

  test("records TypeScript through source maps", () => {
    write(dir, { "test/other.test.js": 'import { expect, test } from "vitest";\ntest("other", () => {\n  expect(1).toBe(1);\n});\n' });
    commitAll(dir);
    const result = run([]);
    assert.equal(result.status, 0, result.output);
    const { coverage } = data(dir);
    assert.deepEqual(coverage["test/add.test.ts > adds"].lines["src/math.ts"], [1]);
    assert.ok(coverage["test/add.test.ts > adds"].lines["test/add.test.ts"].includes(4));
  });

  test("keeps Vitest's order when the configuration is invalid", () => {
    write(dir, BAD_CONFIG);
    const result = run([]);
    assert.equal(result.status, 0, result.output);
    assert.match(result.stderr, /frontrun: frontrun\.config\.json must be an object\. Keeping Vitest's order\./);
  });
});

describe("mocha", { concurrency: false }, () => {
  const dir = fixture(
    {
      "package.json": JSON.stringify({ type: "module" }),
      ".mocharc.json": JSON.stringify({ require: [path.join(ROOT, "src", "mocha.js")], spec: ["test/**/*.test.js"] }),
      "src/math.js": "export function add(a, b) {\n  return a + b;\n}\n",
      "test/add.test.js": 'import assert from "node:assert";\nimport { add } from "../src/math.js";\ndescribe("math", () => {\n  it("adds", () => {\n    assert.equal(add(1, 2), 3);\n  });\n  it.skip("skips");\n  describe("nested", () => {\n    it("adds again", () => {\n      assert.equal(add(2, 2), 4);\n    });\n  });\n});\n',
      "test/other.test.js": 'import assert from "node:assert";\nit("other", () => {\n  assert.equal(1, 1);\n});\n',
    },
    { link: ["mocha"] },
  );
  /**
   * @param {string[]} args
   * @param {NodeJS.ProcessEnv} [env]
   */
  const run = (args, env) => runTests("mocha", dir, args, env);

  test("does not record a run with grep", () => {
    const result = run(["--grep", "adds"]);
    assert.equal(result.status, 0, result.output);
    assert.equal(data(dir).baseline, undefined);
    assert.deepEqual(Object.keys(data(dir).history).sort(), ["test/add.test.js > math > adds", "test/add.test.js > math > nested > adds again"]);
  });

  test("records nested suites", () => {
    const result = run([]);
    assert.equal(result.status, 0, result.output);
    const { coverage } = data(dir);
    assert.deepEqual(Object.keys(coverage).sort(), ["test/add.test.js > math > adds", "test/add.test.js > math > nested > adds again", "test/other.test.js > other"]);
    // Lines that run when the files load, such as the function declaration, belong to every test.
    assert.deepEqual(coverage["test/add.test.js > math > nested > adds again"].lines["src/math.js"], [1, 2, 3]);
    assert.deepEqual(coverage["test/other.test.js > other"].lines["src/math.js"], [1]);
  });

  test("selects tests within nested suites", () => {
    write(dir, { "src/math.js": "export function add(a, b) {\n  return b + a;\n}\n" });
    const result = run([], { FRONTRUN_ONLY: "affected" });
    assert.equal(result.status, 0, result.output);
    assert.match(result.stderr, /frontrun: running 2 of 3 tests: 2 cover changed lines\./);
    assert.doesNotMatch(result.stdout, /other/);
  });

  test("does nothing in parallel mode", () => {
    const before = JSON.stringify(data(dir).history);
    const result = run(["--parallel"]);
    assert.equal(result.status, 0, result.output);
    assert.equal(JSON.stringify(data(dir).history), before);
  });

  test("keeps Mocha's order when the configuration is invalid", () => {
    write(dir, BAD_CONFIG);
    const result = run([]);
    assert.equal(result.status, 0, result.output);
    assert.match(result.stderr, /frontrun: frontrun\.config\.json must be an object\. Keeping Mocha's order\./);
  });
});

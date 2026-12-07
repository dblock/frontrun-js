import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { after, describe, test } from "node:test";
import { cleanup, commitAll, data, fixture, frontrun, ROOT, runTests, write } from "./helpers.js";

after(cleanup);

const MATH = "function add(a, b) {\n  return a + b;\n}\n\nfunction sub(a, b) {\n  return a - b;\n}\n";
const CHANGED = MATH.replace("a - b", "a - b + 0");
const BROKEN = MATH.replace("a - b", "a + b");

/** @typedef {"vitest" | "jest" | "mocha"} Runner */

/** @type {Record<Runner, { files: Record<string, string>, math: (source: string) => string, args: string[] }>} */
const SETUPS = {
  vitest: {
    files: {
      "package.json": JSON.stringify({ type: "module", devDependencies: { vitest: "*" } }),
      "vitest.config.js": 'import frontrun from "frontrun/vitest";\nexport default { plugins: [frontrun()], test: { fileParallelism: false } };\n',
      "test/add.test.js": 'import { describe, expect, test } from "vitest";\nimport { add } from "../src/math.js";\ndescribe("add", () => {\n  test("adds", () => {\n    expect(add(1, 2)).toBe(3);\n  });\n});\n',
      "test/sub.test.js": 'import { expect, test } from "vitest";\nimport { sub } from "../src/math.js";\ntest("subtracts", () => {\n  expect(sub(3, 2)).toBe(1);\n});\n',
    },
    math: (source) => `${source}\nexport { add, sub };\n`,
    args: ["--reporter=verbose"],
  },
  jest: {
    files: {
      "package.json": JSON.stringify({ devDependencies: { jest: "*" } }),
      "jest.config.js": 'const frontrun = require("frontrun/jest").default;\nmodule.exports = frontrun({ testEnvironment: "node" });\n',
      "test/add.test.js": 'const { add } = require("../src/math.js");\ndescribe("add", () => {\n  test("adds", () => {\n    expect(add(1, 2)).toBe(3);\n  });\n});\n',
      "test/sub.test.js": 'const { sub } = require("../src/math.js");\ntest("subtracts", () => {\n  expect(sub(3, 2)).toBe(1);\n});\n',
    },
    math: (source) => `${source}\nmodule.exports = { add, sub };\n`,
    args: ["--verbose"],
  },
  mocha: {
    files: {
      "package.json": JSON.stringify({ type: "module", devDependencies: { mocha: "*" } }),
      ".mocharc.json": JSON.stringify({ require: [path.join(ROOT, "src", "mocha.js")], spec: ["test/**/*.test.js"] }),
      "test/add.test.js": 'import assert from "node:assert";\nimport { add } from "../src/math.js";\ndescribe("add", () => {\n  it("adds", () => {\n    assert.equal(add(1, 2), 3);\n  });\n});\n',
      "test/sub.test.js": 'import assert from "node:assert";\nimport { sub } from "../src/math.js";\nit("subtracts", () => {\n  assert.equal(sub(3, 2), 1);\n});\n',
    },
    math: (source) => `${source}\nexport { add, sub };\n`,
    args: [],
  },
};

const ADD = "test/add.test.js > add > adds";
const SUB = "test/sub.test.js > subtracts";

/**
 * The position of each name in the output, so tests can check the order.
 * @param {string} output
 * @param {string[]} names
 */
function order(output, names) {
  return names.filter((name) => output.includes(name)).sort((a, b) => output.indexOf(a) - output.indexOf(b));
}

for (const runner of /** @type {Runner[]} */ (["vitest", "jest", "mocha"])) {
  const setup = SETUPS[runner];
  describe(runner, { concurrency: false }, () => {
    const dir = fixture({ ...setup.files, "src/math.js": setup.math(MATH) }, { link: [runner] });
    /**
     * @param {NodeJS.ProcessEnv} [env]
     * @param {string[]} [args]
     */
    const run = (env = {}, args = []) => runTests(runner, dir, [...setup.args, ...args], env);

    test("records coverage and history on a clean tree", () => {
      const result = run();
      assert.equal(result.status, 0, result.output);
      const { baseline, history, coverage } = data(dir);
      assert.equal(baseline.framework, runner);
      assert.equal(baseline.tests, 2);
      assert.deepEqual(Object.keys(coverage).sort(), [ADD, SUB]);
      assert.deepEqual(coverage[ADD].file, "test/add.test.js");
      assert.ok(coverage[ADD].lines["src/math.js"].includes(2), JSON.stringify(coverage[ADD]));
      assert.ok(!coverage[ADD].lines["src/math.js"].includes(6), JSON.stringify(coverage[ADD]));
      assert.ok(coverage[SUB].lines["src/math.js"].includes(6), JSON.stringify(coverage[SUB]));
      assert.deepEqual(Object.keys(history).sort(), [ADD, SUB]);
      assert.deepEqual(history[SUB].passed, [true]);
      assert.ok(!existsSync(path.join(dir, "node_modules", ".cache", "frontrun", "runs")));
    });

    test("lists and describes the recorded data", () => {
      const status = frontrun(dir, ["status"]);
      assert.equal(status.status, 0, status.output);
      assert.match(status.stdout, new RegExp(`^Data: node_modules/.cache/frontrun\\.\\nFramework: ${runner}\\.\\nBaseline: [0-9a-f]{12} from \\S+ with Node\\.js \\S+, 2 tests\\.\\nHistory: 2 tests, 0 failed recently\\.\\nChanges: 0 files changed, 0 tests cover changed lines, 0 test files changed\\.\\n`));
      const tests = frontrun(dir, ["list", "--format", "tests"]);
      assert.deepEqual(tests.stdout.trim().split("\n").sort(), [ADD, SUB]);
    });

    test("runs the tests that cover a change first, and only those with FRONTRUN_ONLY", () => {
      write(dir, { "src/math.js": setup.math(CHANGED) });
      const list = frontrun(dir, ["list", "--only", "likely", "--explain"]);
      assert.equal(list.stdout, "test/sub.test.js\n");
      assert.equal(list.stderr, "test/sub.test.js  covers a changed line\n");
      assert.equal(frontrun(dir, ["list"]).stdout, "test/sub.test.js\ntest/add.test.js\n");
      const likely = run({ FRONTRUN_ONLY: "likely" });
      assert.equal(likely.status, 0, likely.output);
      assert.doesNotMatch(likely.output, /working tree/);
      assert.match(likely.output, /frontrun: running 1 of 2 test(?: file)?s: 1 covers a changed line\./);
      assert.match(likely.output, /subtracts/);
      assert.doesNotMatch(likely.output, /adds/);
      const all = run();
      assert.equal(all.status, 0, all.output);
      assert.match(all.stderr, /frontrun: the working tree has changes, so no coverage is recorded\./);
      assert.deepEqual(order(all.output, ["subtracts", "adds"]), ["subtracts", "adds"]);
      assert.equal(data(dir).history[ADD].passed.length, 2);
    });

    test("runs recently failed tests first", () => {
      write(dir, { "src/math.js": setup.math(BROKEN) });
      commitAll(dir);
      const failing = run();
      assert.notEqual(failing.status, 0, failing.output);
      assert.deepEqual(data(dir).history[SUB].passed.at(-1), false);
      assert.equal(data(dir).baseline.sha.length, 40);
      write(dir, { "src/math.js": setup.math(MATH) });
      commitAll(dir);
      assert.equal(frontrun(dir, ["list", "--only", "likely"]).stdout, "test/sub.test.js\n");
      const status = frontrun(dir, ["status"]);
      assert.match(status.stdout, /History: 2 tests, 1 failed recently\./);
      const fixed = run();
      assert.equal(fixed.status, 0, fixed.output);
      assert.deepEqual(order(fixed.output, ["subtracts", "adds"]), ["subtracts", "adds"]);
      assert.equal(data(dir).baseline.sha.length, 40);
    });

    test("does nothing when FRONTRUN=0", () => {
      const before = JSON.stringify(data(dir));
      write(dir, { "src/math.js": setup.math(CHANGED) });
      const result = run({ FRONTRUN: "0", FRONTRUN_ONLY: "likely" });
      assert.equal(result.status, 0, result.output);
      assert.doesNotMatch(result.output, /frontrun:/);
      assert.match(result.output, /adds/);
      assert.equal(JSON.stringify(data(dir)), before);
      write(dir, { "src/math.js": setup.math(MATH) });
    });

    test("runs every test when the changes cannot pick tests", () => {
      write(dir, { "src/extra.js": "export const x = 1;\n" });
      const result = run({ FRONTRUN_ONLY: "likely" });
      assert.equal(result.status, 0, result.output);
      assert.match(result.output, /frontrun: running every test because src\/extra\.js is new\./);
      assert.match(result.output, /adds/);
      assert.match(result.output, /subtracts/);
      const list = frontrun(dir, ["list", "--only", "affected"]);
      assert.equal(list.stderr, "frontrun: listing every test because src/extra.js is new.\n");
      assert.equal(list.stdout.trim().split("\n").length, 2);
    });
  });
}

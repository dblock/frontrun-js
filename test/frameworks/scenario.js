import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { commitAll, data, fixture, frontrun, runTests, write } from "../helpers.js";

const MATH = "function add(a, b) {\n  return a + b;\n}\n\nfunction sub(a, b) {\n  return a - b;\n}\n";
const CHANGED = MATH.replace("a - b", "a - b + 0");
const BROKEN = MATH.replace("a - b", "a + b");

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

/**
 * The scenario that every framework runs: record, change a line, select, fail, disable, and add a file.
 * @param {string} runner The framework's name in the registry.
 * @param {import("../helpers.js").Runner} setup The framework's test/frameworks/<name>.js.
 */
export function scenario(runner, setup) {
  describe(`${runner} scenario`, { concurrency: false }, () => {
    const dir = fixture({ ...setup.files, "src/math.js": setup.math(MATH) }, { link: [runner] });
    /**
     * @param {NodeJS.ProcessEnv} [env]
     * @param {string[]} [args]
     */
    const run = (env = {}, args = []) => runTests(setup.command, dir, [...setup.args, ...args], env);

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

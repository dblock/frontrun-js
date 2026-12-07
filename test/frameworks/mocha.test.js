import assert from "node:assert/strict";
import path from "node:path";
import { after, describe, test } from "node:test";
import { BAD_CONFIG, cleanup, data, fixture, ROOT, runTests, write } from "../helpers.js";
import setup from "./mocha.js";
import { scenario } from "./scenario.js";

after(cleanup);

scenario("mocha", setup);

describe("mocha", { concurrency: false }, () => {
  const dir = fixture(
    {
      "package.json": JSON.stringify({ type: "module" }),
      ".mocharc.json": JSON.stringify({ require: [path.join(ROOT, "src", "frameworks", "mocha", "hooks.js")], spec: ["test/**/*.test.js"] }),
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
  const run = (args, env) => runTests(setup.command, dir, args, env);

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

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, describe, test } from "node:test";
import { BAD_CONFIG, cleanup, commitAll, data, fixture, ROOT, runTests, write } from "../helpers.js";
import setup from "./vitest.js";
import { scenario } from "./scenario.js";

after(cleanup);

scenario("vitest", setup);

const VITEST_MAJOR = Number(JSON.parse(readFileSync(path.join(ROOT, "node_modules", "vitest", "package.json"), "utf8")).version.split(".")[0]);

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
  const run = (args) => runTests(setup.command, dir, args);

  test("does not record a partial run", () => {
    const named = run(["-t", "adds"]);
    assert.equal(named.status, 0, named.output);
    assert.match(named.stderr, /custom sequencer/);
    assert.equal(data(dir).baseline, undefined);
    assert.deepEqual(Object.keys(data(dir).history), ["test/add.test.ts > adds"]);
  });

  // On Windows CI, Vitest reports that it cannot find the file of a file:line location; -t covers partial runs there.
  test("does not record a run of a location", { skip: (process.platform === "win32" && "Vitest does not find the location on Windows CI") || (VITEST_MAJOR < 3 && "Vitest 2 has no file:line locations") }, () => {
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

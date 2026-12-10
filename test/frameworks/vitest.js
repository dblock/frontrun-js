import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..", "..");

/**
 * How the tests run Vitest: the arguments that start it, and the project of the shared scenario in scenario.js.
 * @type {import("../helpers.js").Runner}
 */
export default {
  command: [path.join(ROOT, "node_modules", "vitest", "vitest.mjs"), "run"],
  files: {
    "package.json": JSON.stringify({ type: "module", devDependencies: { vitest: "*" } }),
    "vitest.config.js": 'import frontrun from "frontrun/vitest";\nexport default { plugins: [frontrun()], test: { fileParallelism: false } };\n',
    "test/add.test.js": 'import { describe, expect, test } from "vitest";\nimport { add } from "../src/math.js";\ndescribe("add", () => {\n  test("adds", () => {\n    expect(add(1, 2)).toBe(3);\n  });\n});\n',
    "test/sub.test.js": 'import { expect, test } from "vitest";\nimport { sub } from "../src/math.js";\ntest("subtracts", () => {\n  expect(sub(3, 2)).toBe(1);\n});\n',
  },
  math: (source) => `${source}\nexport { add, sub };\n`,
  install: (version) => [`vitest@${version}`],
  args: ["--reporter=verbose"],
};

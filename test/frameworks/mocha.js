import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..", "..");

/**
 * How the tests run Mocha: the arguments that start it, and the project of the shared scenario in scenario.js.
 * @type {import("../helpers.js").Runner}
 */
export default {
  command: [path.join(ROOT, "node_modules", "mocha", "bin", "mocha.js")],
  files: {
    "package.json": JSON.stringify({ type: "module", devDependencies: { mocha: "*" } }),
    ".mocharc.json": JSON.stringify({ require: [path.join(ROOT, "src", "frameworks", "mocha", "hooks.js")], spec: ["test/**/*.test.js"] }),
    "test/add.test.js": 'import assert from "node:assert";\nimport { add } from "../src/math.js";\ndescribe("add", () => {\n  it("adds", () => {\n    assert.equal(add(1, 2), 3);\n  });\n});\n',
    "test/sub.test.js": 'import assert from "node:assert";\nimport { sub } from "../src/math.js";\nit("subtracts", () => {\n  assert.equal(sub(3, 2), 1);\n});\n',
  },
  math: (source) => `${source}\nexport { add, sub };\n`,
  install: (version) => [`mocha@${version}`],
  args: [],
};

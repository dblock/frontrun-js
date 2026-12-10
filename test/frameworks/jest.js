import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..", "..");

/**
 * How the tests run Jest: the arguments that start it, and the project of the shared scenario in scenario.js.
 * @type {import("../helpers.js").Runner}
 */
export default {
  command: [path.join(ROOT, "node_modules", "jest", "bin", "jest.js"), "--runInBand"],
  files: {
    "package.json": JSON.stringify({ devDependencies: { jest: "*" } }),
    "jest.config.js": 'const frontrun = require("frontrun/jest").default;\nmodule.exports = frontrun({ testEnvironment: "node" });\n',
    "test/add.test.js": 'const { add } = require("../src/math.js");\ndescribe("add", () => {\n  test("adds", () => {\n    expect(add(1, 2)).toBe(3);\n  });\n});\n',
    "test/sub.test.js": 'const { sub } = require("../src/math.js");\ntest("subtracts", () => {\n  expect(sub(3, 2)).toBe(1);\n});\n',
  },
  math: (source) => `${source}\nmodule.exports = { add, sub };\n`,
  install: (version) => [`jest@${version}`, `@jest/test-sequencer@${version}`],
  args: ["--verbose"],
};

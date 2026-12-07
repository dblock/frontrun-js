import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { main, USAGE } from "../src/cli.js";
import { Store } from "../src/core/store.js";
import { cleanup, fixture, frontrun, git, write } from "./helpers.js";

after(cleanup);

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

/**
 * Runs the command in-process and captures its output.
 * @param {string[]} argv
 * @param {{ root?: string, env?: NodeJS.ProcessEnv }} [options]
 */
function cli(argv, { root = process.cwd(), env = {} } = {}) {
  let stdout = "";
  let stderr = "";
  const status = main(argv, { out: { write: (text) => (stdout += text) }, err: { write: (text) => (stderr += text) }, env, root });
  return { status, stdout, stderr };
}

test("prints the version and usage", () => {
  assert.deepEqual(cli(["--version"]), { status: 0, stdout: `${version}\n`, stderr: "" });
  assert.deepEqual(cli(["-v"]), { status: 0, stdout: `${version}\n`, stderr: "" });
  assert.deepEqual(cli(["--help"]), { status: 0, stdout: USAGE, stderr: "" });
  assert.deepEqual(cli(["-h"]), { status: 0, stdout: USAGE, stderr: "" });
  assert.deepEqual(cli([]), { status: 2, stdout: "", stderr: USAGE });
});

test("rejects unknown commands, options, and arguments", () => {
  assert.deepEqual(cli(["run"]), { status: 2, stdout: "", stderr: "frontrun: unknown command run.\n" });
  assert.deepEqual(cli(["list", "--only", "all"]), { status: 2, stdout: "", stderr: 'frontrun: --only must be likely or affected, not "all".\n' });
  assert.deepEqual(cli(["list", "--format", "json"]), { status: 2, stdout: "", stderr: 'frontrun: --format must be files or tests, not "json".\n' });
  // Node.js words its option errors differently across versions.
  const bogus = cli(["list", "--bogus"]);
  assert.equal(bogus.status, 2);
  assert.match(bogus.stderr, /^frontrun: Unknown option '--bogus'\.(?: .*\.)?\n$/);
  const extra = cli(["status", "extra"]);
  assert.equal(extra.status, 2);
  assert.match(extra.stderr, /^frontrun: Unexpected argument 'extra'\..*\n$/);
});

test("explains configuration errors and an unknown framework", () => {
  const root = fixture({ "frontrun.config.json": "[]" });
  assert.deepEqual(cli(["status"], { root }), { status: 1, stdout: "", stderr: "frontrun: frontrun.config.json must be an object.\n" });
  write(root, { "frontrun.config.json": "{}" });
  assert.deepEqual(cli(["list"], { root }), { status: 1, stdout: "", stderr: "frontrun: cannot tell the test framework; set framework in frontrun.config.json.\n" });
  const closed = {
    write() {
      throw new TypeError("closed");
    },
  };
  assert.throws(() => main(["--version"], { out: closed }), TypeError);
});

test("describes a project without data", () => {
  const root = fixture({ "package.json": JSON.stringify({ devDependencies: { vitest: "1" } }), "a.test.js": "" });
  assert.deepEqual(cli(["status"], { root }), {
    status: 0,
    stdout: "Data: node_modules/.cache/frontrun.\nFramework: vitest.\nBaseline: none, because there is no baseline yet.\nHistory: 0 tests, 0 failed recently.\nLikely: every test, because there is no baseline yet.\n",
    stderr: "",
  });
  assert.deepEqual(cli(["list", "--only", "likely"], { root }), { status: 0, stdout: "a.test.js\n", stderr: "frontrun: listing every test because there is no baseline yet.\n" });
  assert.deepEqual(cli(["list", "--format", "tests"], { root }), { status: 0, stdout: "", stderr: "" });
});

test("lists by the recorded framework, with data outside the project", () => {
  const root = fixture({ "spec/a.test.js": "", "spec/b.test.js": "", "src/a.js": "a\n" });
  const dir = `${root}-data`;
  const store = new Store(dir);
  store.writeBaseline({ sha: git(root, "rev-parse", "HEAD").trim(), framework: "mocha", tests: { "spec/a.test.js > a": { file: "spec/a.test.js", lines: { "src/a.js": [1] } } } });
  store.updateHistory(new Map([["spec/b.test.js > b", { file: "spec/b.test.js", passed: false, duration: 1 }], ["gone.test.js > g", { file: "gone.test.js", passed: false, duration: 1 }]]));
  write(root, { "src/a.js": "A\n" });
  const env = { FRONTRUN_DIR: dir };
  const status = cli(["status"], { root, env });
  assert.match(status.stdout, new RegExp(`^Data: ${dir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.\\nFramework: mocha\\.\\nBaseline: [0-9a-f]{12} from .+, 1 test\\.\\nHistory: 2 tests, 2 failed recently\\.\\nChanges: 1 file changed, 1 test covers changed lines, 0 test files changed\\.\\n`));
  assert.deepEqual(cli(["list", "--only", "affected"], { root, env }), { status: 0, stdout: "spec/a.test.js\n", stderr: "" });
  assert.deepEqual(cli(["list", "--only", "likely", "--format", "tests", "--explain"], { root, env }), {
    status: 0,
    stdout: "spec/a.test.js > a\nspec/b.test.js > b\ngone.test.js > g\n",
    stderr: "spec/a.test.js > a  covers a changed line\nspec/b.test.js > b  failed recently\ngone.test.js > g  failed recently\n",
  });
});

test("runs as a command", () => {
  const root = fixture({});
  const result = frontrun(root, ["--version"]);
  assert.deepEqual([result.status, result.stdout], [0, `${version}\n`]);
  const failed = frontrun(root, ["status"]);
  assert.deepEqual([failed.status, failed.stderr], [1, "frontrun: cannot tell the test framework; set framework in frontrun.config.json.\n"]);
  assert.equal(frontrun(root, ["nope"]).status, 2);
});

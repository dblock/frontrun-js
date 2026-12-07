import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { CoverageIndex } from "../src/core/changes.js";
import { Configuration } from "../src/core/config.js";
import { Git } from "../src/core/git.js";
import { Plan } from "../src/core/plan.js";
import { compareKeys, REASONS } from "../src/core/ranker.js";
import { Selection } from "../src/core/selection.js";
import { Store } from "../src/core/store.js";
import { cleanup, fixture, git, write } from "./helpers.js";

after(cleanup);

const SOURCE = ["export function add(a, b) {", "  return a + b;", "}", "", "export function sub(a, b) {", "  return a - b;", "}", ""].join("\n");
const COVERAGE = {
  "test/add.test.js > adds": { file: "test/add.test.js", lines: { "src/math.js": [1, 2, 3] } },
  "test/sub.test.js > subtracts": { file: "test/sub.test.js", lines: { "src/math.js": [5, 6, 7] } },
  "test/other.test.js > other": { file: "test/other.test.js", lines: {} },
};

/**
 * A repository with a baseline, then the given changes.
 * @param {Record<string, string>} changes
 * @param {{ history?: Map<string, import("../src/core/store.js").Result>, files?: Record<string, string> }} [options]
 */
function plan(changes = {}, { history, files = {} } = {}) {
  const root = fixture({ "package.json": "{}", "src/math.js": SOURCE, "test/add.test.js": "", "test/sub.test.js": "", "test/other.test.js": "", ...files });
  const config = Configuration.load({ root, env: {} });
  const store = new Store(config.dataPath);
  store.writeBaseline({ sha: git(root, "rev-parse", "HEAD").trim(), framework: "vitest", tests: COVERAGE });
  if (history) store.updateHistory(history);
  write(root, changes);
  return Plan.load(config, { framework: "vitest" });
}

/** @param {Plan} subject */
const affected = (subject) => [...subject.changes.affected].sort();

test("indexes the lines each test ran", () => {
  const index = new CoverageIndex(COVERAGE);
  assert.ok(index.has("src/math.js"));
  assert.ok(!index.has("src/other.js"));
  assert.deepEqual(index.keys("src/math.js", [2, 6]), ["test/add.test.js > adds", "test/sub.test.js > subtracts"]);
  assert.deepEqual(index.keys("src/other.js", [1]), []);
  assert.deepEqual(new CoverageIndex(undefined).keys("a", [1]), []);
  assert.ok(!new CoverageIndex({ a: /** @type {any} */ ({ file: "a" }) }).has("a"));
});

test("finds the tests that cover changed lines", () => {
  const subject = plan({ "src/math.js": SOURCE.replace("a - b", "a - b + 0") });
  assert.deepEqual(affected(subject), ["test/sub.test.js > subtracts"]);
  assert.deepEqual(subject.changes.paths, ["src/math.js"]);
  assert.equal(subject.fullReason, undefined);
  assert.ok(subject.data());
});

test("maps added lines to the lines around them", () => {
  const subject = plan({ "src/math.js": SOURCE.replace("  return a + b;\n", "  return a + b;\n  // note\n  void 0;\n") });
  assert.deepEqual(affected(subject), ["test/add.test.js > adds"]);
});

test("skips blank and comment changes", () => {
  const subject = plan({ "src/math.js": `// header\n/* block\n * more\n */\n${SOURCE}\n` });
  assert.deepEqual(affected(subject), []);
  assert.equal(subject.fullReason, undefined);
});

test("records changed test files, ignored files, and full-run files", () => {
  const subject = plan({ "test/add.test.js": "changed", "test/new.test.js": "", "README.md": "changed" });
  assert.deepEqual([...subject.changes.testFiles].sort(), ["test/add.test.js", "test/new.test.js"]);
  assert.equal(subject.fullReason, undefined);
  assert.equal(plan({ "package.json": '{"name":"x"}' }).fullReason, "package.json always means a full run");
});

test("gives the first change no test maps", () => {
  assert.equal(plan({ "src/math.js": SOURCE.replace("}\n\n", "}\nexport const x = 1;\n") }).fullReason, "src/math.js changes line 4, which no test runs");
  assert.equal(plan({ "src/new.js": "" }).fullReason, "src/new.js is new");
  assert.equal(plan({ "data.csv": "changed" }, { files: { "data.csv": "" } }).fullReason, "data.csv is not a JavaScript file");
  const added = plan({}, { files: { "src/added.js": "" } });
  assert.equal(added.fullReason, undefined);
});

test("treats a staged new file as new", () => {
  const subject = plan({ "src/staged.js": "x" });
  git(subject.config.root, "add", "src/staged.js");
  const reloaded = Plan.load(subject.config, { framework: "vitest" });
  assert.equal(reloaded.fullReason, "src/staged.js is new");
});

test("explains why the changes cannot pick tests", () => {
  const root = fixture({ "src/a.js": "" });
  const config = Configuration.load({ root, env: {} });
  const none = Plan.load(config, { framework: "vitest" });
  assert.equal(none.fullReason, "there is no baseline yet");
  assert.ok(!none.data());
  const store = new Store(config.dataPath);
  store.writeBaseline({ sha: "0".repeat(40), framework: "vitest", tests: COVERAGE });
  assert.equal(Plan.load(config, { framework: "vitest" }).fullReason, "the baseline commit 000000000000 is not available");
  rmSync(path.join(root, ".git"), { recursive: true });
  assert.equal(Plan.load(config, { framework: "vitest", git: new Git(root) }).fullReason, "Git is not available");
  assert.equal(Plan.load(config, { framework: "jest" }).fullReason, "the baseline was recorded with vitest");
});

test("ranks tests by tier, duration, and seed", () => {
  const history = new Map([
    ["test/sub.test.js > subtracts", { file: "test/sub.test.js", passed: false, duration: 5 }],
    ["test/other.test.js > other", { file: "test/other.test.js", passed: false, duration: 1 }],
    ["test/add.test.js > adds", { file: "test/add.test.js", passed: true, duration: 3 }],
  ]);
  const subject = plan({ "src/math.js": SOURCE.replace("a - b", "b - a").replace("a + b", "b + a"), "test/new.test.js": "" }, { history });
  const { ranker } = subject;
  assert.equal(ranker.tier("test/sub.test.js > subtracts", "test/sub.test.js"), 1);
  assert.equal(ranker.tier(undefined, "test/new.test.js"), 2);
  assert.equal(ranker.tier("test/add.test.js > adds", "test/add.test.js"), 3);
  assert.equal(ranker.tier("test/other.test.js > other", "test/other.test.js"), 4);
  assert.equal(ranker.tier("x", "x.test.js"), 5);
  assert.equal(ranker.tier(undefined, undefined), 5);
  assert.equal(ranker.reason(2), REASONS[2]);
  assert.equal(ranker.duration("test/sub.test.js > subtracts"), 5);
  assert.equal(ranker.duration(undefined), 0);
  assert.equal(ranker.failed(undefined), false);
  assert.deepEqual(ranker.sortKey("test/add.test.js > adds", "test/add.test.js").slice(0, 2), [3, 3]);
  assert.equal(ranker.tiebreak("x"), ranker.tiebreak("x"));
  assert.notEqual(ranker.tiebreak("x"), ranker.tiebreak("y"));
  const known = subject.knownTests();
  assert.deepEqual(known.get("test/sub.test.js"), ["test/sub.test.js > subtracts"]);
  assert.deepEqual(subject.fileKey("test/sub.test.js", known).slice(0, 2), [1, 5]);
  assert.deepEqual(subject.fileKey("test/new.test.js", known).slice(0, 2), [2, 0]);
  const sorted = ["test/other.test.js", "test/add.test.js", "test/new.test.js", "test/sub.test.js"].sort((a, b) => compareKeys(subject.fileKey(a, known), subject.fileKey(b, known)));
  assert.deepEqual(sorted, ["test/sub.test.js", "test/new.test.js", "test/add.test.js", "test/other.test.js"]);
  assert.ok(compareKeys([1, 0, 2], [1, 0, 1]) > 0);
});

test("counts only the last failed runs", () => {
  const failing = new Map([["test/add.test.js > adds", { file: "test/add.test.js", passed: false, duration: 0 }]]);
  const subject = plan({}, { history: failing });
  subject.store.updateHistory(new Map([["test/add.test.js > adds", { file: "test/add.test.js", passed: true, duration: 0 }]]));
  const reloaded = Plan.load(subject.config, { framework: "vitest" });
  assert.equal(reloaded.ranker.failed("test/add.test.js > adds"), false);
  const config = Configuration.load({ root: subject.config.root, env: { FRONTRUN_FAILED_RUNS: "2" } });
  assert.equal(Plan.load(config, { framework: "vitest" }).ranker.failed("test/add.test.js > adds"), true);
});

test("summarizes a selection", () => {
  const subject = plan({ "src/math.js": SOURCE.replace("a - b", "b - a") });
  const likely = new Selection(subject, "likely");
  assert.equal(likely.allReason, undefined);
  assert.ok(likely.includes(4));
  assert.ok(!likely.includes(5));
  assert.ok(!new Selection(subject, "affected").includes(4));
  assert.equal(likely.summary([5, 5]), "no tests cover the changes.");
  assert.equal(likely.summary([3, 5]), "running 1 of 2 tests: 1 covers a changed line.");
  assert.equal(likely.summary([1, 3, 2, 4, 4, 5]), "running 5 of 6 tests: 2 cover changed lines, 1 is in a changed test file, 2 failed recently.");
  assert.equal(likely.summary([2, 2, 5], "test files"), "running 2 of 3 test files: 2 are new or changed.");
  assert.equal(likely.summary([2, 5], "test files"), "running 1 of 2 test files: 1 is new or changed.");
  assert.equal(likely.summary([2, 2]), "running 2 of 2 tests: 2 are in changed test files.");
  const full = new Selection(plan({ "src/new.js": "" }), "likely");
  assert.ok(full.includes(5));
  assert.equal(full.summary([5]), "running every test because src/new.js is new.");
});

test("ignores history and coverage entries without a file", () => {
  const subject = plan();
  subject.store.cachedHistory = /** @type {any} */ ({ broken: { passed: [true] } });
  assert.deepEqual([...subject.knownTests().keys()].sort(), ["test/add.test.js", "test/other.test.js", "test/sub.test.js"]);
});

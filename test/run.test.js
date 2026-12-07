import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { Configuration } from "../src/core/config.js";
import { addResult, Run } from "../src/core/run.js";
import { cleanup, commitAll, fixture, write } from "./helpers.js";

after(cleanup);

/**
 * @param {string} root
 * @param {NodeJS.ProcessEnv} [env]
 */
const start = (root, env = {}) => new Run({ config: Configuration.load({ root, env }), framework: "jest" });

test("combines repeated results", () => {
  const results = new Map();
  addResult(results, "a", { file: "a.test.js", passed: true, duration: 1 });
  addResult(results, "a", { file: "a.test.js", passed: false, duration: 2 });
  assert.deepEqual(results.get("a"), { file: "a.test.js", passed: false, duration: 3 });
});

test("records only full runs of a committed, clean tree", () => {
  const root = fixture({ "a.js": "" }, { commit: false });
  assert.equal(start(root).start({ full: false }), undefined);
  assert.equal(start(root, { FRONTRUN_RECORD: "0" }).start({ full: true }), undefined);
  assert.equal(start(root).start({ full: true, conflict: "the reason" }), undefined);
  assert.equal(start(root).start({ full: true }), undefined, "dirty");
  const empty = fixture({}, { commit: false });
  write(empty, { ".gitignore": "*\n" });
  assert.equal(start(empty).start({ full: true }), undefined, "no commit");
  commitAll(root);
  const run = start(root);
  const value = JSON.parse(/** @type {string} */ (run.start({ full: true })));
  assert.ok(run.recording);
  assert.equal(value.root, root);
  assert.deepEqual(value.exclude, [run.config.dataPath]);
  assert.ok(value.dir.startsWith(path.join(run.config.dataPath, "runs")));
});

test("merges the workers' shards and removes them", () => {
  const root = fixture({ "a.js": "" });
  const run = start(root);
  assert.deepEqual(run.collect(), { coverage: {}, files: new Set(), focused: false });
  run.start({ full: true });
  assert.deepEqual(run.collect(), { coverage: {}, files: new Set(), focused: false });
  const shards = /** @type {string} */ (run.shards);
  mkdirSync(shards, { recursive: true });
  writeFileSync(path.join(shards, "1.json"), JSON.stringify({ file: "a.test.js", tests: { "a t": { file: "a.test.js", lines: { "a.js": [3, 1] } } } }));
  writeFileSync(path.join(shards, "2.json"), JSON.stringify({ file: "a.test.js", focused: true, tests: { "a t": { file: "a.test.js", lines: { "a.js": [2, 3], "b.js": [1] } } } }));
  writeFileSync(path.join(shards, "notes.txt"), "");
  const { coverage, files, focused } = run.collect((key) => key.replace(" ", " > "));
  assert.ok(focused);
  assert.deepEqual(coverage, { "a > t": { file: "a.test.js", lines: { "a.js": [1, 2, 3], "b.js": [1] } } });
  assert.deepEqual(files, new Set(["a.test.js"]));
  const other = path.join(path.dirname(shards), "other");
  mkdirSync(other);
  run.cleanup();
  assert.ok(!existsSync(shards));
  assert.ok(existsSync(other));
});

test("writes the baseline only when the run recorded, completed, passed, and HEAD did not move", () => {
  const root = fixture({ "a.js": "" });
  const results = new Map([["a > t", { file: "a.test.js", passed: true, duration: 1 }]]);
  const coverage = { "a > t": { file: "a.test.js", lines: {} } };
  const moved = start(root);
  moved.start({ full: true });
  write(root, { "b.js": "" });
  commitAll(root);
  moved.finish({ results, complete: true, passed: true, coverage });
  assert.equal(moved.store.baseline, undefined);
  for (const [complete, passed] of [[false, true], [true, false]]) {
    const run = start(root);
    run.start({ full: true });
    run.finish({ results, complete, passed, coverage });
    assert.equal(run.store.baseline, undefined);
  }
  const run = start(root);
  run.start({ full: true });
  run.finish({ results, complete: true, passed: true, coverage });
  assert.equal(start(root).store.baseline?.tests, 1);
});

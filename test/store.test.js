import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { FORMAT, HISTORY_SIZE, Store } from "../src/core/store.js";
import { cleanup, fixture } from "./helpers.js";

after(cleanup);

const tests = { "a.test.js > a": { file: "a.test.js", lines: { "src/a.js": [1, 2] } } };

test("explains why there is no usable baseline", () => {
  const dir = path.join(fixture({}, { commit: false }), "data");
  assert.equal(new Store(dir).baselineProblem, "there is no baseline yet");
  mkdirSync(dir);
  writeFileSync(path.join(dir, "baseline.json"), JSON.stringify({ format: 0 }));
  assert.equal(new Store(dir).baselineProblem, "the baseline has another data format");
  writeFileSync(path.join(dir, "baseline.json"), JSON.stringify({ format: FORMAT, framework: "jest" }));
  assert.equal(new Store(dir, "vitest").baselineProblem, "the baseline was recorded with jest");
  assert.equal(new Store(dir, "jest").baselineProblem, "the coverage map is missing");
  writeFileSync(path.join(dir, "coverage.json.gz"), "not gzip");
  assert.equal(new Store(dir).coverage, undefined);
  writeFileSync(path.join(dir, "baseline.json"), "[]");
  assert.equal(new Store(dir).baseline, undefined);
});

test("writes the baseline and coverage map, and reads them back", () => {
  const dir = path.join(fixture({}, { commit: false }), "data");
  const store = new Store(dir, "vitest");
  store.writeBaseline({ sha: "abc", framework: "vitest", tests });
  const read = new Store(dir, "vitest");
  assert.equal(read.baselineProblem, undefined);
  assert.deepEqual(read.coverage, tests);
  assert.equal(read.baseline?.sha, "abc");
  assert.equal(read.baseline?.tests, 1);
  assert.equal(read.baseline?.node, process.versions.node);
  assert.match(String(read.baseline?.time), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
});

test("keeps the last results of each test", () => {
  const dir = path.join(fixture({}, { commit: false }), "data");
  const store = new Store(dir);
  assert.deepEqual(store.history, {});
  for (let run = 0; run < HISTORY_SIZE + 2; run++) {
    store.updateHistory(new Map([["a", { file: "a.test.js", passed: run !== 0, duration: 1.23456 }]]));
  }
  store.updateHistory(new Map([["b", { file: "b.test.js", passed: false, duration: 2 }]]));
  const history = new Store(dir).history;
  assert.equal(history.a.passed.length, HISTORY_SIZE);
  assert.ok(history.a.passed.every(Boolean));
  assert.equal(history.a.duration, 1.235);
  assert.deepEqual(history.b, { file: "b.test.js", passed: [false], duration: 2 });
  store.updateHistory(new Map([["b", { file: "b.test.js", passed: true, duration: 1 }]]), new Set(["b"]));
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(path.join(dir, "history.json"), "utf8"))), ["b"]);
});

test("starts over from a history entry without results", () => {
  const dir = path.join(fixture({}, { commit: false }), "data");
  mkdirSync(dir);
  writeFileSync(path.join(dir, "history.json"), JSON.stringify({ a: { file: "a.test.js" } }));
  const store = new Store(dir);
  store.updateHistory(new Map([["a", { file: "a.test.js", passed: true, duration: 0 }]]));
  assert.deepEqual(store.history.a.passed, [true]);
});

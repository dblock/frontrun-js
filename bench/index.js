// Benchmarks Frontrun's expensive phases and the `frontrun list` command against generated projects.
// Usage: node bench/index.js [--quick]. See CONTRIBUTING.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Bench } from "tinybench";
import { CoverageIndex } from "../src/core/changes.js";
import { main } from "../src/cli.js";
import { Configuration } from "../src/core/config.js";
import { Plan } from "../src/core/plan.js";
import { alignLines } from "../src/core/recorder.cjs";
import { orderFiles } from "../src/core/run.js";
import { Store } from "../src/core/store.js";

const QUICK = process.argv.includes("--quick");
const SIZES = QUICK ? [100, 1000] : [100, 1000, 5000];
const TESTS_PER_FILE = 10;
const SOURCE_LINES = 200;
const CHANGED_FILES = 3;

/**
 * A seeded pseudo-random generator (mulberry32), so every run generates the same project.
 * @param {number} seed
 */
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {string} dir
 * @param {...string} args
 */
function git(dir, ...args) {
  return execFileSync("git", ["-c", "user.name=Bench", "-c", "user.email=bench@example.com", ...args], { cwd: dir, encoding: "utf8" }).trim();
}

/** @param {number} line */
const sourceLine = (line) => `export const value${line} = ${line};`;

/**
 * Creates a Git repository with `tests` tests, one source file per test file, recorded coverage, history, and changed lines.
 * @param {number} tests
 */
function generate(tests) {
  const next = random(tests);
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "frontrun-bench-")));
  const files = tests / TESTS_PER_FILE;
  const sources = Array.from({ length: files }, (_, index) => `src/module${index}.js`);
  const testFiles = Array.from({ length: files }, (_, index) => `test/module${index}.test.js`);
  mkdirSync(path.join(dir, "src"));
  mkdirSync(path.join(dir, "test"));
  writeFileSync(path.join(dir, ".gitignore"), "node_modules/\n");
  writeFileSync(path.join(dir, "package.json"), "{}\n");
  for (const source of sources) writeFileSync(path.join(dir, source), `${Array.from({ length: SOURCE_LINES }, (_, index) => sourceLine(index + 1)).join("\n")}\n`);
  for (const file of testFiles) writeFileSync(path.join(dir, file), 'import { test } from "vitest";\n');
  git(dir, "init", "-q", "-b", "main");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "Generate.");
  /** @type {import("../src/core/store.js").Coverage} */
  const coverage = {};
  /** @type {Map<string, import("../src/core/store.js").Result>} */
  const results = new Map();
  for (let index = 0; index < tests; index++) {
    const file = testFiles[Math.floor(index / TESTS_PER_FILE)];
    const key = `${file} > test ${index}`;
    /** @type {Record<string, number[]>} */
    const lines = {};
    // Each test runs a range of its own module and of two other random modules.
    for (const source of new Set([sources[Math.floor(index / TESTS_PER_FILE)], sources[Math.floor(next() * files)], sources[Math.floor(next() * files)]])) {
      const start = 1 + Math.floor(next() * (SOURCE_LINES - 60));
      lines[source] = Array.from({ length: 20 + Math.floor(next() * 40) }, (_, offset) => start + offset);
    }
    coverage[key] = { file, lines };
    results.set(key, { file, passed: next() > 0.01, duration: next() * 50 });
  }
  const store = new Store(path.join(dir, "node_modules", ".cache", "frontrun"), "vitest");
  store.writeBaseline({ sha: git(dir, "rev-parse", "HEAD"), framework: "vitest", tests: coverage });
  store.updateHistory(results);
  // Change a line that the first test of a few modules ran, and find every test that ran it independently of Frontrun.
  /** @type {Set<string>} */
  const affected = new Set();
  for (let index = 0; index < CHANGED_FILES; index++) {
    const module = (index * 7) % files;
    const source = sources[module];
    const covered = coverage[`${testFiles[module]} > test ${module * TESTS_PER_FILE}`].lines[source];
    const line = covered[Math.floor(covered.length / 2)];
    const text = Array.from({ length: SOURCE_LINES }, (_, offset) => (offset + 1 === line ? `export const value${line} = -${line};` : sourceLine(offset + 1)));
    writeFileSync(path.join(dir, source), `${text.join("\n")}\n`);
    for (const [key, test] of Object.entries(coverage)) if (test.lines[source]?.includes(line)) affected.add(key);
  }
  return { dir, coverage, testFiles, affected };
}

/** A writable that discards output. */
const sink = { write: () => true };

const rows = [];
const created = [];
try {
  for (const size of SIZES) {
    const { dir, coverage, testFiles, affected } = generate(size);
    created.push(dir);
    const config = Configuration.load({ root: dir, env: {} });
    const load = () => Plan.load(config, { framework: "vitest" });
    // Check the results before timing them, so a benchmark cannot measure broken behavior.
    const plan = load();
    assert.equal(plan.fullReason, undefined);
    assert.deepEqual([...plan.changes.affected].sort(), [...affected].sort());
    const ordered = orderFiles(plan, testFiles, "affected").files;
    assert.deepEqual(new Set(ordered), new Set([...affected].map((key) => coverage[key].file)));
    const disk = Array.from({ length: size }, (_, index) => sourceLine(index + 1)).join("\n");
    const generated = disk.replaceAll(/= (\d*7);/g, "= ($1);");
    assert.deepEqual(alignLines(generated, disk)(0), [1]);

    const bench = new Bench({ name: `${size} tests`, time: QUICK ? 200 : 1000 });
    bench
      .add("read coverage", () => new Store(config.dataPath, "vitest").coverage)
      .add("index coverage", () => new CoverageIndex(coverage))
      .add("load plan with git diff", load)
      .add("order files", () => orderFiles(plan, testFiles, "likely"))
      .add(`align ${size} lines`, () => alignLines(generated, disk)(0))
      .add("frontrun list", () => assert.equal(main(["list", "--only", "affected"], { out: sink, err: sink, env: {}, root: dir }), 0));
    await bench.run();
    for (const task of bench.tasks) {
      const latency = task.result.latency;
      rows.push({ Tests: size, Task: task.name, "Mean (ms)": latency.mean.toFixed(3), "p99 (ms)": latency.p99.toFixed(3), Samples: latency.samplesCount });
    }
  }
} finally {
  for (const dir of created) rmSync(dir, { recursive: true, force: true });
}

console.log(`Node.js ${process.version}, ${process.platform} ${process.arch}`);
console.table(rows);
if (process.env.GITHUB_STEP_SUMMARY) {
  const columns = Object.keys(rows[0]);
  const table = [`| ${columns.join(" | ")} |`, `| ${columns.map(() => "---").join(" | ")} |`, ...rows.map((row) => `| ${columns.map((column) => row[/** @type {keyof typeof row} */ (column)]).join(" | ")} |`)];
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Benchmarks\n\nNode.js ${process.version}, ${process.platform} ${process.arch}.\n\n${table.join("\n")}\n`);
}

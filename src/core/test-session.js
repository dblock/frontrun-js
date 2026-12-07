import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { Plan } from "./plan.js";
import { addResult, Run } from "./run.js";
import { Selection } from "./selection.js";
/** @import { Configuration, Framework } from "./config.js" */
/** @import { Coverage, Result } from "./store.js" */

const require = createRequire(import.meta.url);
const { Recorder, toObject, mergeLines } = require("./recorder.cjs");

/** @typedef {Map<string, Set<number>>} LineSets */

/**
 * One test run of a runner that orders individual tests and runs them in this process, such as Mocha: the configuration, the plan, the coverage of each test, and the run that records it. The integration walks the runner's tests and reports each one.
 */
export class TestSession {
  /**
   * @param {Configuration} config
   * @param {Framework} framework
   */
  constructor(config, framework) {
    this.config = config;
    this.framework = framework;
    this.run = new Run({ config, framework });
    /** @type {{ take(): LineSets, flushRaw(): void } | undefined} */
    this.recorder = this.run.start({ full: !config.only }) ? new Recorder({ root: config.root, exclude: [config.dataPath] }) : undefined;
    /** @type {Map<string, Result>} */
    this.results = new Map();
    /** @type {Map<string, LineSets>} */
    this.lines = new Map();
    /** @type {LineSets} */
    this.loaded = new Map();
    /** @type {Map<string, LineSets>} */
    this.fileLines = new Map();
    /** @type {Set<string>} */
    this.expected = new Set();
    this.excluded = 0;
    this.only = false;
    /** @type {Selection | undefined} */
    this.selection = undefined;
  }

  /**
   * Loads the plan once the runner has loaded its tests, and before any of them runs.
   * @param {{ only: boolean }} options Only is whether the runner runs just some tests, as with `.only`.
   */
  begin({ only }) {
    if (this.recorder) this.loaded = this.recorder.take();
    this.only = only;
    const plan = Plan.load(this.config, { framework: this.framework });
    this.selection = this.config.only ? new Selection(plan, this.config.only) : undefined;
    this.known = plan.knownTests();
    return plan;
  }

  /**
   * Whether the selection keeps a test of a tier. Every test stays without a selection.
   * @param {number} tier
   */
  selects(tier) {
    return !this.selection || this.selection.includes(tier);
  }

  /**
   * Writes what the selection runs.
   * @param {number[]} tiers The tier of each test.
   */
  summarize(tiers) {
    if (this.selection) process.stderr.write(`frontrun: ${this.selection.summary(tiers)}\n`);
  }

  /**
   * Assigns what ran since the previous take to every test of the file.
   * @param {string} file The test file of the test that is about to run, relative to the root.
   */
  beforeTest(file) {
    if (!this.recorder) return;
    const lines = this.fileLines.get(file);
    const taken = this.recorder.take();
    if (lines) mergeLines(lines, taken);
    else this.fileLines.set(file, taken);
  }

  /**
   * Assigns what ran since the previous take to the test, and keeps its result.
   * @param {string} key
   * @param {{ file: string, passed: boolean | undefined, duration: number }} test Passed is undefined for a test that did not run.
   */
  afterTest(key, { file, passed, duration }) {
    if (this.recorder) {
      const taken = this.recorder.take();
      const existing = this.lines.get(key);
      if (existing) mergeLines(existing, taken);
      else this.lines.set(key, taken);
    }
    if (passed !== undefined) addResult(this.results, key, { file, passed, duration });
  }

  /** Saves the results, and the coverage map when every test ran and passed. */
  finish() {
    const passed = [...this.results.values()].every((result) => result.passed);
    const knownFiles = [...(this.known?.keys() ?? [])].filter((file) => existsSync(path.join(this.config.root, file)));
    const files = new Set([...this.expected].map((key) => /** @type {string} */ (this.results.get(key)?.file ?? key.split(" > ")[0])));
    const complete = !this.only && this.excluded === 0 && [...this.expected].every((key) => this.results.has(key)) && knownFiles.every((file) => files.has(file));
    /** @type {Coverage | undefined} */
    let coverage;
    if (this.recorder) {
      mergeLines(this.loaded, this.recorder.take());
      coverage = {};
      for (const [key, lines] of this.lines) {
        const result = this.results.get(key);
        if (!result) continue;
        mergeLines(lines, this.loaded);
        mergeLines(lines, this.fileLines.get(result.file) ?? new Map());
        coverage[key] = { file: result.file, lines: toObject(lines) };
      }
      this.recorder.flushRaw();
    }
    this.run.finish({ results: this.results, complete, passed, coverage });
  }
}

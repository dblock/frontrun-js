import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import path from "node:path";
import { Configuration } from "./config.js";
import { FrontrunError, warnOnce } from "./log.js";
import { Plan } from "./plan.js";
import { compareKeys } from "./ranker.js";
import { addResult, Run } from "./run.js";
import { Selection } from "./selection.js";
/** @import { Result } from "./store.js" */

const require = createRequire(import.meta.url);
const { Recorder, toObject, mergeLines } = require("./recorder.cjs");

/** @typedef {{ title: string, file?: string, state?: string, duration?: number, pending?: boolean, isPending(): boolean, titlePath(): string[] }} MochaTest */
/** @typedef {{ title: string, file?: string, root?: boolean, tests: MochaTest[], suites: MochaSuite[], hasOnly(): boolean }} MochaSuite */
/** @typedef {Map<string, Set<number>>} LineSets */

/** Runs a Mocha suite with Frontrun: orders and selects tests, records coverage, and saves results. */
export class MochaSession {
  /**
   * Loads the configuration and starts recording when the run may record. Returns undefined when Frontrun is disabled or misconfigured.
   * @param {{ root?: string }} [options]
   */
  static create({ root = process.cwd() } = {}) {
    try {
      const config = Configuration.load({ root });
      return config.enabled ? new MochaSession(config) : undefined;
    } catch (error) {
      if (!(error instanceof FrontrunError)) throw error;
      warnOnce(`${error.message} Keeping Mocha's order.`);
      return undefined;
    }
  }

  /** @param {Configuration} config */
  constructor(config) {
    this.config = config;
    this.run = new Run({ config, framework: "mocha" });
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
  }

  /**
   * The key of a test: its file relative to the root, and its titles.
   * @param {MochaTest} test
   */
  key(test) {
    return `${this.file(test)} > ${test.titlePath().join(" > ")}`;
  }

  /** @param {{ file?: string }} runnable */
  file(runnable) {
    return runnable.file ? (this.config.relative(runnable.file) ?? runnable.file) : "";
  }

  /**
   * Orders and selects the tests of the root suite before they run.
   * @param {MochaSuite} root
   */
  prepare(root) {
    if (this.recorder) this.loaded = this.recorder.take();
    this.only = root.hasOnly();
    const plan = Plan.load(this.config, { framework: "mocha" });
    const scope = this.config.only;
    const selection = scope ? new Selection(plan, scope) : undefined;
    /** @type {number[]} */
    const tiers = [];
    /** @type {(suite: MochaSuite) => [string, string][]} */
    const visit = (suite) => {
      /** @type {Map<MochaTest, import("./ranker.js").SortKey>} */
      const keys = new Map();
      for (const test of suite.tests) {
        const key = this.key(test);
        const sortKey = plan.ranker.sortKey(key, this.file(test));
        keys.set(test, sortKey);
        if (!test.isPending()) tiers.push(sortKey[0]);
      }
      const kept = suite.tests.filter((test) => test.isPending() || !selection || selection.includes(/** @type {import("./ranker.js").SortKey} */ (keys.get(test))[0]));
      this.excluded += suite.tests.length - kept.length;
      if (plan.data() || selection) kept.sort((a, b) => compareKeys(/** @type {import("./ranker.js").SortKey} */ (keys.get(a)), /** @type {import("./ranker.js").SortKey} */ (keys.get(b))));
      suite.tests.splice(0, suite.tests.length, ...kept);
      /** @type {[string, string][]} */
      const members = kept.filter((test) => !test.isPending()).map((test) => [this.key(test), this.file(test)]);
      for (const test of kept) if (!test.isPending()) this.expected.add(this.key(test));
      /** @type {Map<MochaSuite, import("./ranker.js").SortKey>} */
      const groups = new Map();
      for (const child of suite.suites) {
        const childMembers = visit(child);
        groups.set(child, plan.ranker.groupKey(`${this.file(child)} > ${child.title}`, childMembers, this.file(child)));
        members.push(...childMembers);
      }
      const suites = suite.suites.filter((child) => !selection || countTests(child) > 0);
      if (plan.data() || selection) suites.sort((a, b) => compareKeys(/** @type {import("./ranker.js").SortKey} */ (groups.get(a)), /** @type {import("./ranker.js").SortKey} */ (groups.get(b))));
      suite.suites.splice(0, suite.suites.length, ...suites);
      return members;
    };
    visit(root);
    if (selection) process.stderr.write(`frontrun: ${selection.summary(tiers)}\n`);
    this.known = plan.knownTests();
  }

  /**
   * Assigns what ran since the previous take to every test of the current test's file.
   * @param {MochaTest} test
   */
  beforeTest(test) {
    if (!this.recorder) return;
    const file = this.file(test);
    const lines = this.fileLines.get(file);
    const taken = this.recorder.take();
    if (lines) mergeLines(lines, taken);
    else this.fileLines.set(file, taken);
  }

  /** @param {MochaTest} test */
  afterTest(test) {
    const key = this.key(test);
    if (this.recorder) {
      const taken = this.recorder.take();
      const existing = this.lines.get(key);
      if (existing) mergeLines(existing, taken);
      else this.lines.set(key, taken);
    }
    if (test.state === "passed" || test.state === "failed") {
      addResult(this.results, key, { file: this.file(test), passed: test.state === "passed", duration: test.duration ?? 0 });
    }
  }

  /** Saves the results, and the coverage map when every test ran and passed. */
  finish() {
    const passed = [...this.results.values()].every((result) => result.passed);
    const knownFiles = [...(this.known?.keys() ?? [])].filter((file) => existsSync(path.join(this.config.root, file)));
    const files = new Set([...this.expected].map((key) => /** @type {string} */ (this.results.get(key)?.file ?? key.split(" > ")[0])));
    const complete = !this.only && this.excluded === 0 && [...this.expected].every((key) => this.results.has(key)) && knownFiles.every((file) => files.has(file));
    /** @type {import("./store.js").Coverage | undefined} */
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

/**
 * The number of tests in a suite and its descendants.
 * @param {MochaSuite} suite
 * @returns {number}
 */
function countTests(suite) {
  return suite.tests.length + suite.suites.reduce((sum, child) => sum + countTests(child), 0);
}

/**
 * Root hooks for Mocha. Parallel mode runs each file in its own worker, which Frontrun does not support, so the hooks do nothing there.
 * @param {MochaSession | undefined} session
 */
export function createHooks(session) {
  if (!session || process.env.MOCHA_WORKER_ID !== undefined) return {};
  return {
    /** @this {{ test: { parent: MochaSuite } }} */
    beforeAll() {
      session.prepare(this.test.parent);
    },
    /** @this {{ currentTest: MochaTest }} */
    beforeEach() {
      session.beforeTest(this.currentTest);
    },
    /** @this {{ currentTest: MochaTest }} */
    afterEach() {
      session.afterTest(this.currentTest);
    },
    afterAll() {
      session.finish();
    },
  };
}

/** The root hooks that `--require frontrun/mocha` installs. */
export const mochaHooks = process.env.MOCHA_WORKER_ID === undefined ? createHooks(MochaSession.create()) : {};

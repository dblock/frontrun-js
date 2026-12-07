import { compareKeys } from "../../core/ranker.js";
import { loadConfiguration } from "../../core/session.js";
import { TestSession } from "../../core/test-session.js";
/** @import { SortKey } from "../../core/ranker.js" */

/** @typedef {{ title: string, file?: string, state?: string, duration?: number, pending?: boolean, isPending(): boolean, titlePath(): string[] }} MochaTest */
/** @typedef {{ title: string, file?: string, root?: boolean, tests: MochaTest[], suites: MochaSuite[], hasOnly(): boolean }} MochaSuite */

/** Runs a Mocha suite with Frontrun: orders and selects its tests, and reports each one to the session that records coverage and saves results. */
export class MochaSession extends TestSession {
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
    const plan = this.begin({ only: root.hasOnly() });
    const sorts = Boolean(plan.data() || this.selection);
    /** @type {number[]} */
    const tiers = [];
    /** @type {(suite: MochaSuite) => [string, string][]} */
    const visit = (suite) => {
      /** @type {Map<MochaTest, SortKey>} */
      const keys = new Map();
      for (const test of suite.tests) {
        const sortKey = plan.ranker.sortKey(this.key(test), this.file(test));
        keys.set(test, sortKey);
        if (!test.isPending()) tiers.push(sortKey[0]);
      }
      const kept = suite.tests.filter((test) => test.isPending() || this.selects(/** @type {SortKey} */ (keys.get(test))[0]));
      this.excluded += suite.tests.length - kept.length;
      if (sorts) kept.sort((a, b) => compareKeys(/** @type {SortKey} */ (keys.get(a)), /** @type {SortKey} */ (keys.get(b))));
      suite.tests.splice(0, suite.tests.length, ...kept);
      /** @type {[string, string][]} */
      const members = kept.filter((test) => !test.isPending()).map((test) => [this.key(test), this.file(test)]);
      for (const [key] of members) this.expected.add(key);
      /** @type {Map<MochaSuite, SortKey>} */
      const groups = new Map();
      for (const child of suite.suites) {
        const childMembers = visit(child);
        groups.set(child, plan.ranker.groupKey(`${this.file(child)} > ${child.title}`, childMembers, this.file(child)));
        members.push(...childMembers);
      }
      const suites = suite.suites.filter((child) => !this.selection || countTests(child) > 0);
      if (sorts) suites.sort((a, b) => compareKeys(/** @type {SortKey} */ (groups.get(a)), /** @type {SortKey} */ (groups.get(b))));
      suite.suites.splice(0, suite.suites.length, ...suites);
      return members;
    };
    visit(root);
    this.summarize(tiers);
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
      session.beforeTest(session.file(this.currentTest));
    },
    /** @this {{ currentTest: MochaTest }} */
    afterEach() {
      const test = this.currentTest;
      const passed = test.state === "passed" || test.state === "failed" ? test.state === "passed" : undefined;
      session.afterTest(session.key(test), { file: session.file(test), passed, duration: test.duration ?? 0 });
    },
    afterAll() {
      session.finish();
    },
  };
}

/** The session of this process, or undefined when Frontrun is disabled or misconfigured. */
function start() {
  const config = loadConfiguration({ framework: "mocha", root: process.cwd() });
  return config && new MochaSession(config, "mocha");
}

/** The root hooks that `--require frontrun/mocha` installs. */
export const mochaHooks = process.env.MOCHA_WORKER_ID === undefined ? createHooks(start()) : {};

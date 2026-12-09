import { addResult } from "../../core/run.js";
import { conflict, filtered, state } from "./sequencer.js";
/** @import { Result } from "../../core/store.js" */

/** Saves the results and coverage of a Jest run. */
export default class FrontrunReporter {
  /** @param {Record<string, any>} [globalConfig] */
  constructor(globalConfig) {
    // Jest 29 creates the sequencer without its options, so the session starts recording once the reporter has them.
    const session = state().session;
    if (globalConfig && session?.pending) session.record({ full: !filtered(globalConfig), conflict: conflict(globalConfig) });
    this.onRunStart();
  }

  onRunStart() {
    /** @type {Map<string, Result>} */
    this.results = new Map();
    /** @type {Map<string, string>} */
    this.keys = new Map();
    /** @type {Set<string>} */
    this.ran = new Set();
    /** @type {Set<string>} */
    this.seen = new Set();
  }

  /**
   * @param {unknown} _test
   * @param {{ testFilePath: string, testResults: { ancestorTitles: string[], title: string, fullName: string, status: string, duration?: number | null }[] }} result
   */
  onTestResult(_test, result) {
    const session = state().session;
    if (!session) return;
    this.seen.add(result.testFilePath);
    const file = session.config.relative(result.testFilePath) ?? result.testFilePath;
    for (const test of result.testResults) {
      if (test.status !== "passed" && test.status !== "failed") continue;
      const key = `${file} > ${[...test.ancestorTitles, test.title].join(" > ")}`;
      this.keys.set(`${file} > ${test.fullName}`, key);
      this.ran.add(file);
      addResult(this.results, key, { file, passed: test.status === "passed", duration: test.duration ?? 0 });
    }
  }

  /**
   * @param {unknown} _contexts
   * @param {{ numFailedTests: number, numRuntimeErrorTestSuites: number, wasInterrupted?: boolean, snapshot?: { failure?: boolean } }} results
   */
  onRunComplete(_contexts, results) {
    const current = state();
    const session = current.session;
    current.session = undefined;
    if (!session) return;
    const passed = results.numFailedTests === 0 && results.numRuntimeErrorTestSuites === 0 && !results.snapshot?.failure;
    const complete = !results.wasInterrupted && session.files.every((file) => this.seen.has(file));
    session.finish({ results: this.results, complete, passed, ran: this.ran, rename: (key) => this.keys.get(key) ?? key });
  }
}

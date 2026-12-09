import path from "node:path";
import { fileURLToPath } from "node:url";
import { BaseSequencer } from "vitest/node";
import { addResult } from "../../core/run.js";
import { Session } from "../../core/session.js";
/** @import { Result } from "../../core/store.js" */

const STATE = Symbol.for("frontrun.vitest");
const SETUP = fileURLToPath(new URL("setup.js", import.meta.url));
/** The key under which workers `inject` the recorder's settings. */
const PROVIDED = "frontrun.recorder";

/**
 * The session of the current run, shared by the sequencer and the reporter.
 * @returns {{ session?: Session, legacy?: boolean }}
 */
function state() {
  const holder = /** @type {Record<symbol, { session?: Session, legacy?: boolean }>} */ (/** @type {unknown} */ (globalThis));
  holder[STATE] ??= {};
  return holder[STATE];
}

/**
 * Whether a test file runs only some of its tests, as with `file:line` or a test name.
 * @param {import("vitest/node").TestSpecification} spec
 */
function filtered(spec) {
  const { testLines, testIds, testNamePattern, testTagsFilter } = /** @type {{ testLines?: number[], testIds?: string[], testNamePattern?: RegExp, testTagsFilter?: string[] }} */ (spec);
  return Boolean(testLines?.length || testIds?.length || testNamePattern || testTagsFilter?.length);
}

/**
 * Creates a sequencer that orders test files by Frontrun's plan, on top of another sequencer.
 * @param {typeof BaseSequencer} Base
 * @returns {typeof BaseSequencer}
 */
export function createSequencer(Base = BaseSequencer) {
  return class FrontrunSequencer extends Base {
    /** @param {import("vitest/node").TestSpecification[]} files */
    async sort(files) {
      const sorted = await super.sort(files);
      // Vitest 3.0 has no configureVitest hook, so the sequencer, which every run uses, adds the reporter to the running ones.
      const reporters = /** @type {unknown[]} */ (/** @type {any} */ (this.ctx).reporters);
      if (!reporters.includes(reporter)) reporters.push(reporter);
      const config = this.ctx.config;
      // Vitest 2 calls it globTestSpecs, and reports with onFinished instead of onTestRunEnd.
      const ctx = /** @type {any} */ (this.ctx);
      state().legacy = Number.parseInt(ctx.version, 10) < 3;
      const all = config.watch ? [] : await (ctx.globTestSpecifications ?? ctx.globTestSpecs).call(ctx);
      const full = !config.watch && !config.testNamePattern && !config.shard && config.standalone !== true && !sorted.some(filtered);
      const coverage = config.coverage;
      const conflict = coverage?.enabled && coverage.provider === "v8" ? "Vitest's V8 coverage is on" : undefined;
      const session = Session.start({
        framework: "vitest",
        root: config.root,
        files: sorted.map((spec) => spec.moduleId),
        all: all.map((/** @type {{ moduleId: string }} */ spec) => spec.moduleId),
        full,
        conflict,
        seed: config.sequence?.seed,
      });
      state().session = session;
      // Vitest 3 starts workers with the environment it had before sorting, so the workers get the recorder's settings through `inject`.
      for (const project of new Set(sorted.map((spec) => spec.project))) {
        /** @type {{ provide(key: string, value: string): void }} */ (/** @type {unknown} */ (project)).provide(PROVIDED, process.env.FRONTRUN_RECORDER ?? "");
      }
      if (!session) return sorted;
      const order = new Map(session.files.map((file, index) => [file, index]));
      return sorted.filter((spec) => order.has(spec.moduleId)).sort((a, b) => /** @type {number} */ (order.get(a.moduleId)) - /** @type {number} */ (order.get(b.moduleId)));
    }
  };
}

/**
 * The name of a test with its suites, as in "math > adds".
 * @param {{ name: string, parent: { type: string, name?: string, parent?: any } }} test
 */
function fullName(test) {
  const names = [test.name];
  for (let parent = test.parent; parent && parent.type === "suite"; parent = parent.parent) names.unshift(/** @type {string} */ (parent.name));
  return names.join(" > ");
}

/**
 * Saves the results of a run, and its coverage when the run was complete.
 * @param {{ results: Map<string, Result>, ran: Set<string>, modules: Set<string>, only: boolean, interrupted: boolean, passed: boolean }} run
 */
function finish({ results, ran, modules, only, interrupted, passed }) {
  const current = state();
  const session = current.session;
  current.session = undefined;
  if (!session) return;
  const complete = !interrupted && !only && session.files.every((file) => modules.has(file));
  session.finish({ results, complete, passed, ran });
}

/**
 * The name of a test in Vitest 2's task tree, with its suites.
 * @param {{ name: string, suite?: { name: string, suite?: any, type: string } }} task
 */
function legacyName(task) {
  const names = [task.name];
  for (let suite = task.suite; suite && suite.type === "suite"; suite = suite.suite) names.unshift(suite.name);
  return names.join(" > ");
}

/**
 * The tests under a task of Vitest 2's task tree.
 * @param {any} task
 * @returns {any[]}
 */
function legacyTests(task) {
  return task.type === "test" ? [task] : (task.tasks ?? []).flatMap(legacyTests);
}

/** Saves each run's results and coverage when Vitest finishes. */
export const reporter = {
  /**
   * @param {ReadonlyArray<import("vitest/node").TestModule>} testModules
   * @param {ReadonlyArray<unknown>} unhandledErrors
   * @param {string} reason
   */
  onTestRunEnd(testModules, unhandledErrors, reason) {
    const session = state().session;
    if (!session) return;
    /** @type {Map<string, Result>} */
    const results = new Map();
    /** @type {Set<string>} */
    const ran = new Set();
    let only = false;
    for (const module of testModules) {
      const file = session.config.relative(module.moduleId) ?? module.moduleId;
      // Vitest turns `.only` into "run" and the tests it excludes into "skip", and keeps only this flag on the file.
      if (/** @type {{ task?: { containsOnly?: boolean } }} */ (module).task?.containsOnly) only = true;
      for (const test of module.children.allTests()) {
        const result = test.result();
        if (result.state !== "passed" && result.state !== "failed") continue;
        ran.add(file);
        addResult(results, `${file} > ${fullName(test)}`, { file, passed: result.state === "passed", duration: test.diagnostic()?.duration ?? 0 });
      }
    }
    finish({ results, ran, modules: new Set(testModules.map((module) => module.moduleId)), only, interrupted: reason === "interrupted", passed: reason === "passed" && unhandledErrors.length === 0 });
  },

  /**
   * Vitest 2's equivalent of onTestRunEnd, which Vitest 3 still calls too, so it is ignored there.
   * @param {any[]} [files]
   * @param {unknown[]} [errors]
   */
  onFinished(files = [], errors = []) {
    const session = state().session;
    if (!session || !state().legacy) return;
    /** @type {Map<string, Result>} */
    const results = new Map();
    /** @type {Set<string>} */
    const ran = new Set();
    let passed = errors.length === 0;
    for (const file of files) {
      const relative = session.config.relative(file.filepath) ?? file.filepath;
      for (const test of legacyTests(file)) {
        const state = test.result?.state;
        if (state !== "pass" && state !== "fail") continue;
        if (state === "fail") passed = false;
        ran.add(relative);
        addResult(results, `${relative} > ${legacyName(test)}`, { file: relative, passed: state === "pass", duration: test.result?.duration ?? 0 });
      }
    }
    finish({ results, ran, modules: new Set(files.map((file) => file.filepath)), only: false, interrupted: false, passed });
  },
};

/**
 * The Vitest plugin: runs the test files most likely to fail first, and records the coverage of full runs.
 * @returns {import("vite").Plugin}
 */
export default function frontrun() {
  return /** @type {import("vite").Plugin} */ ({
    name: "frontrun",
    /** @param {{ test?: { sequence?: { sequencer?: typeof BaseSequencer } } }} config */
    config(config) {
      return { server: { fs: { allow: [path.dirname(SETUP)] } }, test: { setupFiles: [SETUP], sequence: { sequencer: createSequencer(config.test?.sequence?.sequencer) } } };
    },
  });
}

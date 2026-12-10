import { fileURLToPath } from "node:url";
import { BaseSequencer } from "vitest/node";
import { addResult } from "../../core/run.js";
import { Session } from "../../core/session.js";
import { addReporter, detect, globSpecifications, serveSetup } from "./compat.js";
import { onFinished } from "./legacy.js";
import { finish, state } from "./state.js";
/** @import { Result } from "../../core/store.js" */

const SETUP = fileURLToPath(new URL("setup.js", import.meta.url));
/** The key under which workers `inject` the recorder's settings. */
const PROVIDED = "frontrun.recorder";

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
      addReporter(this.ctx, reporter);
      detect(this.ctx);
      const config = this.ctx.config;
      const all = config.watch ? [] : await globSpecifications(this.ctx);
      const full = !config.watch && !config.testNamePattern && !config.shard && config.standalone !== true && !sorted.some(filtered);
      const coverage = config.coverage;
      const conflict = coverage?.enabled && coverage.provider === "v8" ? "Vitest's V8 coverage is on" : undefined;
      const session = Session.start({
        framework: "vitest",
        root: config.root,
        files: sorted.map((spec) => spec.moduleId),
        all: all.map((spec) => spec.moduleId),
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

  onFinished,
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
      return { server: serveSetup(SETUP), test: { setupFiles: [SETUP], sequence: { sequencer: createSequencer(config.test?.sequence?.sequencer) } } };
    },
  });
}

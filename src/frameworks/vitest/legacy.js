import { addResult } from "../../core/run.js";
import { finish, state } from "./state.js";
/** @import { Result } from "../../core/store.js" */

// The reporter of Vitest 2, which reports with onFinished and its task tree. Vitest 3 and later report with onTestRunEnd, in plugin.js, and also call onFinished, which is ignored there.
// Vitest 2 keeps no trace of `.only`, so a run with it is recorded as complete.

/**
 * The name of a test in the task tree, with its suites.
 * @param {{ name: string, suite?: { name: string, suite?: any, type: string } }} task
 */
function fullName(task) {
  const names = [task.name];
  for (let suite = task.suite; suite && suite.type === "suite"; suite = suite.suite) names.unshift(suite.name);
  return names.join(" > ");
}

/**
 * The tests under a task of the task tree.
 * @param {any} task
 * @returns {any[]}
 */
function tests(task) {
  return task.type === "test" ? [task] : (task.tasks ?? []).flatMap(tests);
}

/**
 * Saves the results of a Vitest 2 run.
 * @param {any[]} [files]
 * @param {unknown[]} [errors]
 */
export function onFinished(files = [], errors = []) {
  const session = state().session;
  if (!session || !state().legacy) return;
  /** @type {Map<string, Result>} */
  const results = new Map();
  /** @type {Set<string>} */
  const ran = new Set();
  let passed = errors.length === 0;
  for (const file of files) {
    const relative = session.config.relative(file.filepath) ?? file.filepath;
    for (const test of tests(file)) {
      const outcome = test.result?.state;
      if (outcome !== "pass" && outcome !== "fail") continue;
      if (outcome === "fail") passed = false;
      ran.add(relative);
      addResult(results, `${relative} > ${fullName(test)}`, { file: relative, passed: outcome === "pass", duration: test.result?.duration ?? 0 });
    }
  }
  finish({ results, ran, modules: new Set(files.map((file) => file.filepath)), only: false, interrupted: false, passed });
}

/** @import { Session } from "../../core/session.js" */
/** @import { Result } from "../../core/store.js" */

const STATE = Symbol.for("frontrun.vitest");

/**
 * The session of the current run, shared by the sequencer and the reporter.
 * @returns {{ session?: Session, legacy?: boolean }}
 */
export function state() {
  const holder = /** @type {Record<symbol, { session?: Session, legacy?: boolean }>} */ (/** @type {unknown} */ (globalThis));
  holder[STATE] ??= {};
  return holder[STATE];
}

/**
 * Saves the results of a run, and its coverage when the run was complete.
 * @param {{ results: Map<string, Result>, ran: Set<string>, modules: Set<string>, only: boolean, interrupted: boolean, passed: boolean }} run
 */
export function finish({ results, ran, modules, only, interrupted, passed }) {
  const current = state();
  const session = current.session;
  current.session = undefined;
  if (!session) return;
  const complete = !interrupted && !only && session.files.every((file) => modules.has(file));
  session.finish({ results, complete, passed, ran });
}

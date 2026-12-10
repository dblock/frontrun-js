import path from "node:path";
import { state } from "./state.js";

// What differs between the supported Vitest versions, so that plugin.js reads the same for all of them. Each function names the versions it is for.
//
// - Vitest 2 reports with onFinished and its task tree, and Vitest 3 and later with onTestRunEnd. See legacy.js.
// - Vitest 2 names the lookup of test files globTestSpecs, and Vitest 3 and later globTestSpecifications.
// - Vitest 3.0 has no configureVitest hook, which Vitest 3.1 added, so the sequencer adds the reporter.
// - Vitest before 3.2 serves only files under the project's root and its own, so the setup file needs its folder allowed.
// - Vitest 2 has no file:line locations, and Vitest before 5 does not report .only.

/** @typedef {any} Context The Vitest instance of a run, whose shape differs between versions. */

/**
 * Whether Vitest reports with onFinished, as Vitest 2 does.
 * @param {Context} ctx
 */
export function isLegacy(ctx) {
  return Number.parseInt(ctx.version, 10) < 3;
}

/**
 * Remembers which reporting API the running Vitest uses.
 * @param {Context} ctx
 */
export function detect(ctx) {
  state().legacy = isLegacy(ctx);
}

/**
 * Every test file Vitest would run without filters.
 * @param {Context} ctx
 * @returns {Promise<{ moduleId: string }[]>}
 */
export function globSpecifications(ctx) {
  return (ctx.globTestSpecifications ?? ctx.globTestSpecs).call(ctx);
}

/**
 * Adds a reporter to the running ones. Vitest 3.1 and later could do it in configureVitest, but Vitest 3.0 has no such hook, so the sequencer does it for all of them.
 * @param {Context} ctx
 * @param {object} reporter
 */
export function addReporter(ctx, reporter) {
  /** @type {unknown[]} */
  const reporters = ctx.reporters;
  if (!reporters.includes(reporter)) reporters.push(reporter);
}

/**
 * The Vite server options that let Vitest before 3.2 load the setup file from Frontrun's folder.
 * @param {string} setupFile
 */
export function serveSetup(setupFile) {
  return { fs: { allow: [path.dirname(setupFile)] } };
}

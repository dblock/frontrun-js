import { fileURLToPath } from "node:url";

const SETUP = fileURLToPath(new URL("jest/setup.cjs", import.meta.url));
const SEQUENCER = fileURLToPath(new URL("jest/sequencer.js", import.meta.url));
const REPORTER = fileURLToPath(new URL("jest/reporter.js", import.meta.url));

/** @typedef {{ setupFilesAfterEnv?: string[], testSequencer?: string, reporters?: unknown[], [key: string]: unknown }} JestConfig */

/**
 * Adds Frontrun to a Jest configuration: a setup file that records coverage, a sequencer that orders the test files, and a reporter that saves the results. Accepts a configuration object, or a function that returns one.
 * @template {JestConfig | (() => JestConfig | Promise<JestConfig>)} T
 * @param {T} [config]
 * @returns {T extends (...args: any[]) => any ? () => Promise<JestConfig> : JestConfig}
 */
export default function frontrun(config) {
  if (typeof config === "function") return /** @type {any} */ (async () => frontrun(await config()));
  const base = /** @type {JestConfig} */ (config ?? {});
  return /** @type {any} */ ({
    ...base,
    setupFilesAfterEnv: [...(base.setupFilesAfterEnv ?? []), SETUP],
    testSequencer: SEQUENCER,
    reporters: [...(base.reporters ?? ["default"]), REPORTER],
  });
}

import { createRequire } from "node:module";
import path from "node:path";

// What differs between the supported Jest versions, so that sequencer.js and reporter.js read the same for all of them.
//
// - Jest 30 gives the sequencer its global configuration. Jest 27 to 29 give it nothing, so the reporter, which gets the configuration in every version, finishes what the sequencer started. See globalConfig in sequencer.js and recordingOptions below.
// - Jest 27 to 29 give the project's root only with the tests, and Jest 30 in the configuration. See rootDir.
// - Jest 28 and later install @jest/test-sequencer under jest-config, and Jest 27 under @jest/core. See loadSequencer.
// - Jest 30 names the test path filters testPathPatterns, and Jest 27 to 29 testPathPattern. See filtered.
// - Jest 27 has no shards, and no seed before 29.2. Frontrun reads them when they exist.

/** Options that run only some tests, so that a run with any of them is not full. */
const FILTERS = ["testNamePattern", "onlyChanged", "changedSince", "findRelatedTests", "onlyFailures", "lastCommit", "shard", "watch", "watchAll", "listTests"];

/** @typedef {{ context?: { config?: { rootDir?: string } } }} TestWithContext */

/**
 * The project's root: the global configuration's in Jest 30, else the first test's, which only Jest 27 to 29 give.
 * @param {Record<string, any> | undefined} globalConfig
 * @param {TestWithContext[]} [tests]
 * @returns {string}
 */
export function rootDir(globalConfig, tests = []) {
  return globalConfig?.rootDir ?? tests[0]?.context?.config?.rootDir ?? process.cwd();
}

/**
 * Resolves a module as seen from another module's file.
 * @param {NodeJS.Require} from
 * @param {string} name
 */
function resolveFrom(from, name) {
  return createRequire(from.resolve(name));
}

/**
 * Jest's own sequencer class, from the project, or else from Jest's dependencies: its core, or the configuration package, which holds it in Jest 28 and later.
 * @param {string} root
 * @returns {new (options?: unknown) => any}
 */
export function loadSequencer(root) {
  const project = createRequire(path.join(root, "package.json"));
  let resolved;
  try {
    resolved = project.resolve("@jest/test-sequencer");
  } catch {
    const core = resolveFrom(resolveFrom(project, "jest"), "@jest/core");
    try {
      resolved = core.resolve("@jest/test-sequencer");
    } catch {
      resolved = resolveFrom(core, "jest-config").resolve("@jest/test-sequencer");
    }
  }
  const loaded = project(resolved);
  return loaded.default ?? loaded;
}

/**
 * Whether options run only some tests.
 * @param {Record<string, any>} globalConfig
 */
function filtered(globalConfig) {
  if (FILTERS.some((name) => Boolean(globalConfig[name]))) return true;
  if (globalConfig.nonFlagArgs?.length > 0) return true;
  if (globalConfig.testPathPatterns?.patterns?.length > 0) return true;
  return Boolean(globalConfig.testPathPattern);
}

/**
 * Whether the run is full, and why Frontrun cannot record it when Jest's own V8 coverage is on.
 * @param {Record<string, any>} globalConfig
 * @returns {{ full: boolean, conflict?: string }}
 */
export function recordingOptions(globalConfig) {
  const v8 = globalConfig.collectCoverage && globalConfig.coverageProvider === "v8";
  return { full: !filtered(globalConfig), conflict: v8 ? "Jest's V8 coverage is on" : undefined };
}

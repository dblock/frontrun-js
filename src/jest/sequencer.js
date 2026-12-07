import { createRequire } from "node:module";
import path from "node:path";
import { Session } from "../session.js";

const STATE = Symbol.for("frontrun.jest");

/** Options that run only some tests, so that a run with any of them is not full. */
const FILTERS = ["testNamePattern", "onlyChanged", "changedSince", "findRelatedTests", "onlyFailures", "lastCommit", "shard", "watch", "watchAll", "listTests"];

/**
 * The session of the current run, shared with the reporter.
 * @returns {{ session?: Session }}
 */
export function state() {
  const holder = /** @type {Record<symbol, { session?: Session }>} */ (/** @type {unknown} */ (globalThis));
  holder[STATE] ??= {};
  return holder[STATE];
}

/**
 * Jest's own sequencer, from the project, or else from Jest's dependencies.
 * @param {string} rootDir
 */
function loadBase(rootDir) {
  const project = createRequire(path.join(rootDir, "package.json"));
  let resolved;
  try {
    resolved = project.resolve("@jest/test-sequencer");
  } catch {
    const core = createRequire(project.resolve("jest")).resolve("@jest/core");
    resolved = createRequire(core).resolve("@jest/test-sequencer");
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

/** Orders test files by Frontrun's plan, on top of Jest's own sequencer. */
export default class FrontrunSequencer {
  /** @param {{ globalConfig: Record<string, any>, contexts?: unknown }} options */
  constructor(options) {
    const Base = loadBase(options.globalConfig.rootDir);
    this.base = new Base(options);
    this.globalConfig = options.globalConfig;
  }

  /** @param {...any} args */
  shard(...args) {
    return this.base.shard(...args);
  }

  /** @param {...any} args */
  cacheResults(...args) {
    return this.base.cacheResults(...args);
  }

  /** @param {...any} args */
  allFailedTests(...args) {
    return this.base.allFailedTests(...args);
  }

  /** @param {{ path: string }[]} tests */
  async sort(tests) {
    const sorted = /** @type {{ path: string }[]} */ (await this.base.sort(tests));
    const config = this.globalConfig;
    const files = sorted.map((test) => test.path);
    const session = Session.start({
      framework: "jest",
      root: config.rootDir,
      files,
      all: files,
      full: !filtered(config),
      conflict: config.collectCoverage && config.coverageProvider === "v8" ? "Jest's V8 coverage is on" : undefined,
      seed: config.seed,
      runner: "Jest",
    });
    state().session = session;
    if (!session) return sorted;
    const order = new Map(session.files.map((file, index) => [file, index]));
    return sorted.filter((test) => order.has(test.path)).sort((a, b) => /** @type {number} */ (order.get(a.path)) - /** @type {number} */ (order.get(b.path)));
  }
}

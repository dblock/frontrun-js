import { createRequire } from "node:module";
import path from "node:path";
import { Session } from "../../core/session.js";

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
 * Resolves a module as seen from another module's file.
 * @param {NodeJS.Require} from
 * @param {string} name
 */
function resolveFrom(from, name) {
  return createRequire(from.resolve(name));
}

/**
 * Jest's own sequencer, from the project, or else from Jest's dependencies: its core, or the configuration package, which holds it in Jest 28.
 * @param {string} rootDir
 */
function loadBase(rootDir) {
  const project = createRequire(path.join(rootDir, "package.json"));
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
export function filtered(globalConfig) {
  if (FILTERS.some((name) => Boolean(globalConfig[name]))) return true;
  if (globalConfig.nonFlagArgs?.length > 0) return true;
  if (globalConfig.testPathPatterns?.patterns?.length > 0) return true;
  return Boolean(globalConfig.testPathPattern);
}

/**
 * Whether Jest's V8 coverage is on, which Frontrun cannot record next to.
 * @param {Record<string, any>} globalConfig
 */
export function conflict(globalConfig) {
  return globalConfig.collectCoverage && globalConfig.coverageProvider === "v8" ? "Jest's V8 coverage is on" : undefined;
}

/** Orders test files by Frontrun's plan, on top of Jest's own sequencer. */
export default class FrontrunSequencer {
  /**
   * Jest 30 passes its global configuration. Jest 29 passes nothing, so the reporter completes the session when it gets the configuration.
   * @param {{ globalConfig?: Record<string, any>, contexts?: unknown }} [options]
   */
  constructor(options) {
    this.options = options;
    /** @type {any} */
    this.jest = undefined;
    this.globalConfig = options?.globalConfig;
  }

  /**
   * Jest's own sequencer, created on first use because Jest 29 gives the project's root only with the tests.
   * @param {{ context?: { config?: { rootDir?: string } } }[]} tests
   * @returns {any}
   */
  base(tests = []) {
    this.jest ??= new (loadBase(this.globalConfig?.rootDir ?? tests[0]?.context?.config?.rootDir ?? process.cwd()))(this.options);
    return this.jest;
  }

  /** @param {any[]} tests @param {...any} args */
  shard(tests, ...args) {
    return this.base(tests).shard(tests, ...args);
  }

  /** @param {...any} args */
  cacheResults(...args) {
    return this.base(args[0]).cacheResults(...args);
  }

  /** @param {any[]} tests @param {...any} args */
  allFailedTests(tests, ...args) {
    return this.base(tests).allFailedTests(tests, ...args);
  }

  /** @param {{ path: string, context?: { config?: { rootDir?: string } } }[]} tests */
  async sort(tests) {
    const sorted = /** @type {{ path: string }[]} */ (await this.base(tests).sort(tests));
    const config = this.globalConfig;
    const files = sorted.map((test) => test.path);
    const session = Session.start({
      framework: "jest",
      root: config?.rootDir ?? tests[0]?.context?.config?.rootDir ?? process.cwd(),
      files,
      all: files,
      full: config ? !filtered(config) : undefined,
      conflict: config ? conflict(config) : undefined,
      seed: config?.seed,
    });
    state().session = session;
    if (!session) return sorted;
    const order = new Map(session.files.map((file, index) => [file, index]));
    return sorted.filter((test) => order.has(test.path)).sort((a, b) => /** @type {number} */ (order.get(a.path)) - /** @type {number} */ (order.get(b.path)));
  }
}

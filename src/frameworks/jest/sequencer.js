import { Session } from "../../core/session.js";
import { loadSequencer, recordingOptions, rootDir } from "./compat.js";

const STATE = Symbol.for("frontrun.jest");

/**
 * The session of the current run, shared with the reporter.
 * @returns {{ session?: Session }}
 */
export function state() {
  const holder = /** @type {Record<symbol, { session?: Session }>} */ (/** @type {unknown} */ (globalThis));
  holder[STATE] ??= {};
  return holder[STATE];
}

/** Orders test files by Frontrun's plan, on top of Jest's own sequencer. */
export default class FrontrunSequencer {
  /**
   * Jest 30 passes its global configuration. Jest 27 to 29 pass nothing, so the reporter completes the session when it gets the configuration.
   * @param {{ globalConfig?: Record<string, any>, contexts?: unknown }} [options]
   */
  constructor(options) {
    this.options = options;
    /** @type {any} */
    this.jest = undefined;
    this.globalConfig = options?.globalConfig;
  }

  /**
   * Jest's own sequencer, created on first use because Jest 27 to 29 give the project's root only with the tests.
   * @param {import("./compat.js").TestWithContext[]} tests
   * @returns {any}
   */
  base(tests = []) {
    this.jest ??= new (loadSequencer(rootDir(this.globalConfig, tests)))(this.options);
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

  /** @param {({ path: string } & import("./compat.js").TestWithContext)[]} tests */
  async sort(tests) {
    const sorted = /** @type {{ path: string }[]} */ (await this.base(tests).sort(tests));
    const config = this.globalConfig;
    const files = sorted.map((test) => test.path);
    const session = Session.start({
      framework: "jest",
      root: rootDir(config, tests),
      files,
      all: files,
      // Without the global configuration, the session waits for the reporter to say whether the run is full.
      ...(config ? recordingOptions(config) : { full: undefined }),
      seed: config?.seed,
    });
    state().session = session;
    if (!session) return sorted;
    const order = new Map(session.files.map((file, index) => [file, index]));
    return sorted.filter((test) => order.has(test.path)).sort((a, b) => /** @type {number} */ (order.get(a.path)) - /** @type {number} */ (order.get(b.path)));
  }
}

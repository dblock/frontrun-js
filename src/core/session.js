import { frameworks } from "../frameworks/index.js";
import { Configuration } from "./config.js";
import { FrontrunError, warnOnce } from "./log.js";
import { Plan } from "./plan.js";
import { orderFiles, Run } from "./run.js";
/** @import { Framework } from "./config.js" */
/** @import { Coverage, Result } from "./store.js" */

/**
 * Loads the configuration of a run. Returns undefined when Frontrun is disabled, and after a warning when it is misconfigured, so that the runner keeps its own order.
 * @param {{ framework: Framework, root: string }} options
 */
export function loadConfiguration({ framework, root }) {
  try {
    const config = Configuration.load({ root });
    return config.enabled ? config : undefined;
  } catch (error) {
    if (!(error instanceof FrontrunError)) throw error;
    warnOnce(`${error.message} Keeping ${frameworks[framework].title}'s order.`);
    return undefined;
  }
}

/**
 * One test run of a runner that orders test files, such as Vitest or Jest: the configuration, the order of its test files, and the run that records it.
 */
export class Session {
  /**
   * Orders and selects test files. Returns undefined, after a warning, when Frontrun is disabled or misconfigured.
   * @param {{ framework: Framework, root: string, files: string[], all: string[], full?: boolean, conflict?: string, seed?: number | string }} options Files are absolute paths in the runner's order; all is every test file the runner would run without filters. Leave full undefined to call record later, when the runner knows its options.
   */
  static start({ framework, root, files, all, full, conflict, seed }) {
    const config = loadConfiguration({ framework, root });
    if (config) return new Session({ config, framework, files, all, full, conflict, seed });
    delete process.env.FRONTRUN_RECORDER;
    return undefined;
  }

  /**
   * @param {{ config: Configuration, framework: Framework, files: string[], all: string[], full?: boolean, conflict?: string, seed?: number | string }} options
   */
  constructor({ config, framework, files, all, full, conflict, seed }) {
    this.config = config;
    this.framework = framework;
    /** @type {Map<string, string>} Absolute path by relative path. */
    const byRelative = new Map();
    for (const file of files) byRelative.set(config.relative(file) ?? file, file);
    const plan = Plan.load(config, { framework, seed });
    const { files: ordered, summary } = orderFiles(plan, [...byRelative.keys()], config.only);
    if (summary) process.stderr.write(`frontrun: ${summary}\n`);
    /** Absolute paths in the new order, or in the runner's order when there is no data. */
    this.files = plan.data() || config.only ? ordered.map((file) => /** @type {string} */ (byRelative.get(file))) : files;
    /** Test files the selection left out. */
    this.excluded = files.length - this.files.length;
    const allFiles = new Set(all.map((file) => config.relative(file) ?? file));
    /** Whether the selection kept every test file the runner would run. */
    this.whole = this.excluded === 0 && allFiles.size === byRelative.size && [...allFiles].every((file) => byRelative.has(file));
    this.full = false;
    this.run = new Run({ config, framework });
    /** Relative paths of the files that run. */
    this.expected = new Set(this.files.map((file) => config.relative(file) ?? file));
    /** Whether record has not been called yet. */
    this.pending = full === undefined;
    if (full === undefined) delete process.env.FRONTRUN_RECORDER;
    else this.record({ full, conflict });
  }

  /**
   * Starts recording when the run is full. Jest 29 gives its options to the reporter, after the sequencer ordered the files.
   * @param {{ full: boolean, conflict?: string }} options
   */
  record({ full, conflict }) {
    this.pending = false;
    this.full = full && this.whole;
    const recorder = this.run.start({ full: this.full, conflict });
    if (recorder) process.env.FRONTRUN_RECORDER = recorder;
    else delete process.env.FRONTRUN_RECORDER;
  }

  /**
   * Saves the results, and the coverage map when the run was complete and passed.
   * @param {{ results: Map<string, Result>, complete: boolean, passed: boolean, ran: Set<string>, rename?: (key: string) => string }} options Ran is the test files, relative to the root, that ran at least one test. Rename maps a worker's test key to the key of the results.
   */
  finish({ results, complete, passed, ran, rename }) {
    const { coverage, files, focused } = this.run.collect(rename);
    const recorded = !this.run.recording || [...ran].every((file) => files.has(file));
    const full = this.full && complete && recorded && !focused;
    this.run.finish({ results, complete: full, passed, coverage: /** @type {Coverage} */ (coverage) });
    delete process.env.FRONTRUN_RECORDER;
  }
}

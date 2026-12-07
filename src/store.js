import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

export const FORMAT = 1;
export const HISTORY_SIZE = 10;

/** @typedef {Record<string, number[]>} Lines Line numbers by file. */
/** @typedef {{ file: string, lines: Lines }} CoveredTest */
/** @typedef {Record<string, CoveredTest>} Coverage */
/** @typedef {{ file: string, passed: boolean[], duration: number }} HistoryEntry */
/** @typedef {Record<string, HistoryEntry>} History */
/** @typedef {{ file: string, passed: boolean, duration: number }} Result */
/** @typedef {{ format: number, sha: string, time: string, node: string, framework: string, tests: number }} Baseline */

/** Reads and writes the data directory: the baseline, the coverage map, and the history. */
export class Store {
  /**
   * @param {string} dir
   * @param {string} [framework] The framework whose baseline is usable.
   */
  constructor(dir, framework) {
    this.dir = dir;
    this.framework = framework;
    /** @type {Baseline | undefined | null} */
    this.cachedBaseline = null;
    /** @type {Coverage | undefined | null} */
    this.cachedCoverage = null;
    /** @type {History | null} */
    this.cachedHistory = null;
  }

  /** The baseline metadata, or undefined. */
  get baseline() {
    if (this.cachedBaseline === null) {
      const data = this.readJson("baseline.json");
      this.cachedBaseline = isObject(data) ? /** @type {Baseline} */ (data) : undefined;
    }
    return this.cachedBaseline;
  }

  /** Why the baseline cannot be used, or undefined when it can. */
  get baselineProblem() {
    const data = this.baseline;
    if (!data) return "there is no baseline yet";
    if (data.format !== FORMAT) return "the baseline has another data format";
    if (this.framework && data.framework !== this.framework) return `the baseline was recorded with ${data.framework}`;
    if (!this.coverage) return "the coverage map is missing";
    return undefined;
  }

  /** The tests of the coverage map, each with its file and the lines it ran. */
  get coverage() {
    if (this.cachedCoverage === null) {
      const file = path.join(this.dir, "coverage.json.gz");
      try {
        const data = existsSync(file) ? JSON.parse(gunzipSync(readFileSync(file)).toString("utf8")) : undefined;
        this.cachedCoverage = isObject(data) ? data : undefined;
      } catch {
        this.cachedCoverage = undefined;
      }
    }
    return this.cachedCoverage;
  }

  /** Each test's recent results, oldest first, its last duration in milliseconds, and its file. */
  get history() {
    if (this.cachedHistory === null) {
      const data = this.readJson("history.json");
      this.cachedHistory = isObject(data) ? /** @type {History} */ (data) : {};
    }
    return this.cachedHistory;
  }

  /**
   * Writes the coverage map, then the baseline that points at it.
   * @param {{ sha: string, framework: string, tests: Coverage }} options
   */
  writeBaseline({ sha, framework, tests }) {
    mkdirSync(this.dir, { recursive: true });
    this.atomic("coverage.json.gz", gzipSync(JSON.stringify(tests)));
    this.cachedCoverage = tests;
    this.cachedBaseline = { format: FORMAT, sha, time: new Date().toISOString().replace(/\.\d+Z$/, "Z"), node: process.versions.node, framework, tests: Object.keys(tests).length };
    this.atomic("baseline.json", `${JSON.stringify(this.cachedBaseline, null, 2)}\n`);
  }

  /**
   * Adds results to the history, and forgets tests not in `keep` when given.
   * @param {Map<string, Result>} results
   * @param {Set<string>} [keep]
   */
  updateHistory(results, keep) {
    /** @type {History} */
    const history = {};
    for (const [key, entry] of Object.entries(this.history)) {
      if (!keep || keep.has(key)) history[key] = entry;
    }
    for (const [key, result] of results) {
      const previous = Array.isArray(history[key]?.passed) ? history[key].passed : [];
      history[key] = { file: result.file, passed: [...previous, result.passed].slice(-HISTORY_SIZE), duration: Math.round(result.duration * 1000) / 1000 };
    }
    mkdirSync(this.dir, { recursive: true });
    this.atomic("history.json", JSON.stringify(history));
    this.cachedHistory = history;
  }

  /** @param {string} name */
  readJson(name) {
    try {
      return JSON.parse(readFileSync(path.join(this.dir, name), "utf8"));
    } catch {
      return undefined;
    }
  }

  /**
   * @param {string} name
   * @param {string | Buffer} data
   */
  atomic(name, data) {
    const target = path.join(this.dir, name);
    const temp = `${target}.${process.pid}.tmp`;
    try {
      writeFileSync(temp, data);
      renameSync(temp, target);
    } finally {
      rmSync(temp, { force: true });
    }
  }
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, any>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

import { crc32 } from "node:zlib";
/** @import { Changes } from "./changes.js" */
/** @import { History } from "./store.js" */

export const REASONS = {
  1: "covers a changed line and failed recently",
  2: "is in a new or changed test file",
  3: "covers a changed line",
  4: "failed recently",
  5: "no reason to run early",
};

/** @typedef {[number, number, number]} SortKey Tier, duration, and tiebreak. */

/**
 * Compares sort keys.
 * @param {SortKey} a
 * @param {SortKey} b
 */
export function compareKeys(a, b) {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/** Puts each test in a tier, and orders tests and groups of tests. */
export class Ranker {
  /** @param {{ history: History, changes: Changes, failedRuns: number, seed?: number | string }} options */
  constructor({ history, changes, failedRuns, seed = 0 }) {
    this.history = history;
    this.changes = changes;
    this.failedRuns = failedRuns;
    this.seed = seed;
  }

  /**
   * @param {string | undefined} key
   * @param {string | undefined} file
   */
  tier(key, file) {
    const affected = key !== undefined && this.changes.affected.has(key);
    const failed = this.failed(key);
    if (affected && failed) return 1;
    if (file !== undefined && this.changes.testFiles.has(file)) return 2;
    if (affected) return 3;
    if (failed) return 4;
    return 5;
  }

  /** @param {number} tier */
  reason(tier) {
    return REASONS[/** @type {keyof typeof REASONS} */ (tier)];
  }

  /** @param {string | undefined} key */
  failed(key) {
    const passed = key === undefined ? undefined : this.history[key]?.passed;
    return Array.isArray(passed) && passed.slice(-this.failedRuns).includes(false);
  }

  /** @param {string | undefined} key */
  duration(key) {
    const duration = key === undefined ? undefined : this.history[key]?.duration;
    return typeof duration === "number" ? duration : 0;
  }

  /**
   * Orders a test by tier, then duration, then the seed.
   * @param {string} key
   * @param {string} file
   * @param {string} [id]
   * @returns {SortKey}
   */
  sortKey(key, file, id = key) {
    return [this.tier(key, file), this.duration(key), this.tiebreak(id)];
  }

  /**
   * Orders a group by its best tier, then its total duration, then the seed.
   * @param {string} id
   * @param {[string, string][]} members Each member's key and file.
   * @param {string} [file]
   * @returns {SortKey}
   */
  groupKey(id, members, file) {
    const best = members.length > 0 ? Math.min(...members.map(([key, memberFile]) => this.tier(key, memberFile))) : this.tier(undefined, file);
    return [best, members.reduce((sum, [key]) => sum + this.duration(key), 0), this.tiebreak(id)];
  }

  /** @param {string} id */
  tiebreak(id) {
    return crc32(`${this.seed}:${id}`);
  }
}

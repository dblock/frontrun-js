/** @import { Configuration, Framework } from "./config.js" */
/** @import { FileDiff, Git, Hunk } from "./git.js" */
/** @import { Coverage, Store } from "./store.js" */

const SOURCE = /\.(?:js|mjs|cjs|jsx|ts|mts|cts|tsx)$/;
const BLANK_OR_COMMENT = /^\s*(?:(?:\/\/|\/\*|\*).*)?$/;

/** Finds the tests that ran a line of a file, from a coverage map. */
export class CoverageIndex {
  /** @param {Coverage | undefined} coverage */
  constructor(coverage) {
    /** @type {Map<string, Map<number, string[]>>} */
    this.files = new Map();
    for (const [key, test] of Object.entries(coverage ?? {})) {
      for (const [file, lines] of Object.entries(test.lines ?? {})) {
        let byLine = this.files.get(file);
        if (!byLine) this.files.set(file, (byLine = new Map()));
        for (const line of lines) {
          const keys = byLine.get(line);
          if (keys) keys.push(key);
          else byLine.set(line, [key]);
        }
      }
    }
  }

  /** @param {string} file */
  has(file) {
    return this.files.has(file);
  }

  /**
   * The tests that ran any of the lines.
   * @param {string} file
   * @param {number[]} lines
   */
  keys(file, lines) {
    const byLine = this.files.get(file);
    if (!byLine) return [];
    return [...new Set(lines.flatMap((line) => byLine.get(line) ?? []))];
  }
}

/** The changes since the baseline: tests that ran changed lines, changed test files, and changes no test maps. */
export class Changes {
  /** @param {{ config: Configuration, store: Store, git: Git, framework: Framework }} options */
  constructor({ config, store, git, framework }) {
    this.config = config;
    this.framework = framework;
    /** @type {Set<string>} */
    this.affected = new Set();
    /** @type {Set<string>} */
    this.testFiles = new Set();
    /** @type {Map<string, string>} */
    this.unmapped = new Map();
    /** @type {string[]} */
    this.paths = [];
    this.problem = findProblem(store, git);
    this.index = new CoverageIndex(this.problem ? undefined : store.coverage);
    if (this.problem) return;
    const sha = /** @type {import("./store.js").Baseline} */ (store.baseline).sha;
    for (const diff of git.diff(sha)) this.addDiff(diff);
    for (const file of git.untracked()) this.addNew(file);
  }

  /** Why the changes cannot select tests, or undefined when they can. */
  get fullReason() {
    if (this.problem) return this.problem;
    const first = this.unmapped.entries().next();
    return first.done ? undefined : `${first.value[0]} ${first.value[1]}`;
  }

  /** @param {FileDiff} diff */
  addDiff(diff) {
    if (!this.tracked(diff.path) || this.isTestFile(diff.path)) return;
    if (!SOURCE.test(diff.path) && !this.index.has(diff.path)) return this.unmap(diff.path, "is not a JavaScript file");
    if (diff.status === "added") return this.unmap(diff.path, "is new");
    for (const hunk of diff.hunks) this.addHunk(diff.path, hunk);
  }

  /** @param {string} file */
  addNew(file) {
    if (!this.tracked(file) || this.isTestFile(file)) return;
    this.unmap(file, "is new");
  }

  /**
   * Records a changed path, and whether it still needs mapping.
   * @param {string} file
   */
  tracked(file) {
    if (this.config.ignored(file)) return false;
    this.paths.push(file);
    if (!this.config.fullRunFile(file)) return true;
    this.unmap(file, "always means a full run");
    return false;
  }

  /** @param {string} file */
  isTestFile(file) {
    if (!this.config.testFile(file, this.framework)) return false;
    this.testFiles.add(file);
    return true;
  }

  /**
   * @param {string} file
   * @param {string} reason
   */
  unmap(file, reason) {
    if (!this.unmapped.has(file)) this.unmapped.set(file, reason);
  }

  /**
   * @param {string} file
   * @param {Hunk} hunk
   */
  addHunk(file, hunk) {
    if ([...hunk.removed, ...hunk.added].every((line) => BLANK_OR_COMMENT.test(line))) return;
    const lines = hunk.oldCount === 0 ? [hunk.oldStart, hunk.oldStart + 1] : Array.from({ length: hunk.oldCount }, (_, index) => hunk.oldStart + index);
    const keys = this.index.keys(file, lines);
    if (keys.length > 0) {
      for (const key of keys) this.affected.add(key);
    } else {
      this.unmap(file, `changes line ${Math.max(lines[0], 1)}, which no test runs`);
    }
  }
}

/**
 * @param {Store} store
 * @param {Git} git
 */
function findProblem(store, git) {
  const problem = store.baselineProblem;
  if (problem) return problem;
  if (!git.available()) return "Git is not available";
  const sha = String(store.baseline?.sha);
  return git.ensureCommit(sha) ? undefined : `the baseline commit ${sha.slice(0, 12)} is not available`;
}

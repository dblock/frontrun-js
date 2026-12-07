import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync, rmdirSync, rmSync } from "node:fs";
import path from "node:path";
import { Git } from "./git.js";
import { warnOnce } from "./log.js";
import { compareKeys } from "./ranker.js";
import { Selection } from "./selection.js";
import { Store } from "./store.js";
/** @import { Configuration, Framework, Scope } from "./config.js" */
/** @import { Plan } from "./plan.js" */
/** @import { Coverage, Result } from "./store.js" */

/**
 * Adds a test's result, combining repeated keys: the test failed if any run failed, and took the time of all runs.
 * @param {Map<string, Result>} results
 * @param {string} key
 * @param {Result} result
 */
export function addResult(results, key, result) {
  const previous = results.get(key);
  results.set(key, previous ? { file: result.file, passed: previous.passed && result.passed, duration: previous.duration + result.duration } : result);
}

/**
 * Orders test files by their known tests, and with a scope keeps only the selected ones.
 * @param {Plan} plan
 * @param {string[]} files Test files relative to the root.
 * @param {Scope} [scope]
 */
export function orderFiles(plan, files, scope) {
  const known = plan.knownTests();
  const ranked = files.map((file) => ({ file, key: plan.fileKey(file, known) })).sort((a, b) => compareKeys(a.key, b.key));
  if (!scope) return { files: ranked.map(({ file }) => file), summary: undefined };
  const selection = new Selection(plan, scope);
  return {
    files: ranked.filter(({ key }) => selection.includes(key[0])).map(({ file }) => file),
    summary: selection.summary(
      ranked.map(({ key }) => key[0]),
      "test files",
    ),
  };
}

/** Records a run: whether it may record coverage, where workers write it, and what to save at the end. */
export class Run {
  /**
   * @param {{ config: Configuration, framework: Framework, git?: Git }} options
   */
  constructor({ config, framework, git = new Git(config.root) }) {
    this.config = config;
    this.framework = framework;
    this.git = git;
    this.store = new Store(config.dataPath, framework);
    /** @type {string | undefined} */
    this.sha = undefined;
    /** @type {string | undefined} */
    this.shards = undefined;
  }

  /** Whether this run records coverage. */
  get recording() {
    return this.shards !== undefined;
  }

  /**
   * Decides whether the run records coverage: only a full run on a clean working tree records. Returns the value of `FRONTRUN_RECORDER` for the workers, or undefined.
   * @param {{ full: boolean, conflict?: string }} options
   */
  start({ full, conflict }) {
    if (!full || !this.config.records() || !this.git.available()) return undefined;
    if (conflict) {
      warnOnce(`${conflict}, so no coverage is recorded.`);
      return undefined;
    }
    const dir = this.config.relativeDir;
    if (!this.git.clean(dir ? [dir] : [])) {
      warnOnce("the working tree has changes, so no coverage is recorded.");
      return undefined;
    }
    this.sha = this.git.head();
    if (!this.sha) return undefined;
    this.shards = path.join(this.config.dataPath, "runs", randomUUID());
    return JSON.stringify({ dir: this.shards, root: this.config.root, exclude: [this.config.dataPath] });
  }

  /**
   * The coverage the workers wrote, the test files that wrote it, and whether any of those files has `.only` tests. Repeated keys combine their lines.
   * @param {(key: string) => string} [rename] Maps a worker's test key to the key of the results.
   * @returns {{ coverage: Coverage, files: Set<string>, focused: boolean }}
   */
  collect(rename = (key) => key) {
    /** @type {Coverage} */
    const coverage = {};
    /** @type {Set<string>} */
    const files = new Set();
    let focused = false;
    if (!this.shards) return { coverage, files, focused };
    /** @type {string[]} */
    let names = [];
    try {
      names = readdirSync(this.shards).filter((name) => name.endsWith(".json")).sort();
    } catch {
      // No worker wrote a shard.
    }
    for (const name of names) {
      const shard = JSON.parse(readFileSync(path.join(this.shards, name), "utf8"));
      files.add(shard.file);
      if (shard.focused) focused = true;
      for (const [name, test] of Object.entries(shard.tests)) {
        const key = rename(name);
        const existing = coverage[key];
        if (!existing) {
          coverage[key] = test;
          continue;
        }
        for (const [file, lines] of Object.entries(test.lines)) {
          existing.lines[file] = [...new Set([...(existing.lines[file] ?? []), ...lines])].sort((a, b) => a - b);
        }
      }
    }
    return { coverage, files, focused };
  }

  /**
   * Saves the results, and the coverage map when the run recorded, ran every test, passed, and HEAD did not move.
   * @param {{ results: Map<string, Result>, complete: boolean, passed: boolean, coverage?: Coverage }} options
   */
  finish({ results, complete, passed, coverage }) {
    try {
      this.store.updateHistory(results, complete ? new Set(results.keys()) : undefined);
      if (this.recording && coverage && complete && passed && this.git.head() === this.sha) {
        this.store.writeBaseline({ sha: /** @type {string} */ (this.sha), framework: this.framework, tests: coverage });
      }
    } finally {
      this.cleanup();
    }
  }

  /** Removes the workers' shards. */
  cleanup() {
    if (!this.shards) return;
    rmSync(this.shards, { recursive: true, force: true });
    try {
      rmdirSync(path.dirname(this.shards));
    } catch {
      // Another run still has shards.
    }
  }
}

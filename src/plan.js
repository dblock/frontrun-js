import { Changes } from "./changes.js";
import { Git } from "./git.js";
import { Ranker } from "./ranker.js";
import { Store } from "./store.js";
/** @import { Configuration, Framework } from "./config.js" */

/** The data, the changes, and the ranking for one run or listing. */
export class Plan {
  /**
   * @param {Configuration} config
   * @param {{ framework: Framework, seed?: number | string, git?: Git }} options
   */
  static load(config, { framework, seed = 0, git = new Git(config.root) }) {
    const store = new Store(config.dataPath, framework);
    const changes = new Changes({ config, store, git, framework });
    const ranker = new Ranker({ history: store.history, changes, failedRuns: config.failedRuns, seed });
    return new Plan({ config, store, changes, ranker, framework });
  }

  /** @param {{ config: Configuration, store: Store, changes: Changes, ranker: Ranker, framework: Framework }} options */
  constructor({ config, store, changes, ranker, framework }) {
    this.config = config;
    this.store = store;
    this.changes = changes;
    this.ranker = ranker;
    this.framework = framework;
  }

  /** Whether there is any data to order by. */
  data() {
    return Object.keys(this.store.history).length > 0 || this.store.baselineProblem === undefined;
  }

  /** Why `FRONTRUN_ONLY` and `--only` pick every test, or undefined. */
  get fullReason() {
    return this.changes.fullReason;
  }

  /**
   * The known tests of each test file, from the history and the coverage map.
   * @returns {Map<string, string[]>}
   */
  knownTests() {
    /** @type {Map<string, Set<string>>} */
    const tests = new Map();
    const sources = [this.store.history, this.store.baselineProblem ? {} : (this.store.coverage ?? {})];
    for (const data of sources) {
      for (const [key, entry] of Object.entries(data)) {
        if (typeof entry?.file !== "string") continue;
        let keys = tests.get(entry.file);
        if (!keys) tests.set(entry.file, (keys = new Set()));
        keys.add(key);
      }
    }
    return new Map([...tests].map(([file, keys]) => [file, [...keys]]));
  }

  /**
   * The sort key of a test file, from its known tests.
   * @param {string} file
   * @param {Map<string, string[]>} known
   */
  fileKey(file, known) {
    return this.ranker.groupKey(file, (known.get(file) ?? []).map((key) => [key, file]), file);
  }
}

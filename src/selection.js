/** @import { Scope } from "./config.js" */
/** @import { Plan } from "./plan.js" */

export const LIMITS = { likely: 4, affected: 3 };

/** The tests that `FRONTRUN_ONLY` and `--only` pick: likely is tiers 1 to 4, and affected is tiers 1 to 3. */
export class Selection {
  /**
   * @param {Plan} plan
   * @param {Scope} scope
   */
  constructor(plan, scope) {
    this.plan = plan;
    this.scope = scope;
    this.limit = LIMITS[scope];
  }

  /** Why every test runs, or undefined when the changes pick the tests. */
  get allReason() {
    return this.plan.fullReason;
  }

  /** @param {number} tier */
  includes(tier) {
    return this.allReason !== undefined || tier <= this.limit;
  }

  /**
   * What runs, as in "running 3 of 10 tests: 2 cover changed lines, 1 failed recently."
   * @param {number[]} tiers The tier of each test or test file.
   * @param {"tests" | "test files"} [noun]
   */
  summary(tiers, noun = "tests") {
    if (this.allReason) return `running every test because ${this.allReason}.`;
    const selected = tiers.filter((tier) => tier <= this.limit);
    if (selected.length === 0) return "no tests cover the changes.";
    return `running ${selected.length} of ${tiers.length} ${noun}: ${reasons(selected, noun).join(", ")}.`;
  }
}

/**
 * @param {number[]} tiers
 * @param {string} noun
 */
function reasons(tiers, noun) {
  const lines = tiers.filter((tier) => tier === 1 || tier === 3).length;
  const files = tiers.filter((tier) => tier === 2).length;
  const failed = tiers.filter((tier) => tier === 4).length;
  const list = [];
  if (lines > 0) list.push(lines === 1 ? "1 covers a changed line" : `${lines} cover changed lines`);
  if (files > 0) {
    if (noun === "tests") list.push(files === 1 ? "1 is in a changed test file" : `${files} are in changed test files`);
    else list.push(files === 1 ? "1 is new or changed" : `${files} are new or changed`);
  }
  if (failed > 0) list.push(`${failed} failed recently`);
  return list;
}

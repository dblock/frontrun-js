import { existsSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { Configuration, SCOPES } from "./core/config.js";
import { version } from "./index.js";
import { FrontrunError } from "./core/log.js";
import { Plan } from "./core/plan.js";
import { compareKeys } from "./core/ranker.js";
import { LIMITS, Selection } from "./core/selection.js";
import { Store } from "./core/store.js";
/** @import { Scope } from "./core/config.js" */
/** @import { SortKey } from "./core/ranker.js" */

export const USAGE = `Usage: frontrun list [--only likely|affected] [--format files|tests] [--explain]
       frontrun status
       frontrun --version
`;
const FORMATS = ["files", "tests"];

/** @typedef {{ write(text: string): unknown }} Output */
/** @typedef {{ id: string, tier: number, sortKey: SortKey }} Item */

/** A command-line usage error, which exits with status 2. */
class UsageError extends Error {}

/**
 * Runs the `frontrun` command and returns its exit status.
 * @param {string[]} argv
 * @param {{ out?: Output, err?: Output, env?: NodeJS.ProcessEnv, root?: string }} [options]
 */
export function main(argv, { out = process.stdout, err = process.stderr, env = process.env, root = process.cwd() } = {}) {
  const [command, ...args] = argv;
  try {
    switch (command) {
      case "list":
        return list(args, { out, err, env, root });
      case "status":
        return status(args, { out, env, root });
      case "--version":
      case "-v":
        out.write(`${version}\n`);
        return 0;
      case "--help":
      case "-h":
        out.write(USAGE);
        return 0;
      case undefined:
        err.write(USAGE);
        return 2;
      default:
        throw new UsageError(`unknown command ${command}.`);
    }
  } catch (error) {
    if (error instanceof UsageError) {
      err.write(`frontrun: ${error.message}\n`);
      return 2;
    }
    if (error instanceof FrontrunError) {
      err.write(`frontrun: ${error.message}\n`);
      return 1;
    }
    throw error;
  }
}

/**
 * @param {string[]} args
 * @param {import("node:util").ParseArgsOptionsConfig} options
 */
function parse(args, options) {
  try {
    return parseArgs({ args, options, strict: true, allowPositionals: false }).values;
  } catch (error) {
    throw new UsageError(/** @type {Error} */ (error).message.replace(/\.?$/, "."));
  }
}

/**
 * Prints test files, or tests, in the order they would run.
 * @param {string[]} args
 * @param {{ out: Output, err: Output, env: NodeJS.ProcessEnv, root: string }} io
 */
function list(args, { out, err, env, root }) {
  const options = parse(args, { only: { type: "string" }, format: { type: "string", default: "files" }, explain: { type: "boolean" } });
  const only = /** @type {string | undefined} */ (options.only);
  const format = /** @type {string} */ (options.format);
  if (only !== undefined && !SCOPES.includes(only)) throw new UsageError(`--only must be likely or affected, not ${JSON.stringify(only)}.`);
  if (!FORMATS.includes(format)) throw new UsageError(`--format must be files or tests, not ${JSON.stringify(format)}.`);
  const config = Configuration.load({ root, env });
  const plan = loadPlan(config);
  let items = format === "tests" ? testItems(plan) : fileItems(plan);
  if (only) {
    const selection = new Selection(plan, /** @type {Scope} */ (only));
    if (selection.allReason) err.write(`frontrun: listing every test because ${selection.allReason}.\n`);
    else items = items.filter((item) => item.tier <= LIMITS[/** @type {Scope} */ (only)]);
  }
  for (const item of items.sort((a, b) => compareKeys(a.sortKey, b.sortKey))) {
    out.write(`${item.id}\n`);
    if (options.explain) err.write(`${item.id}  ${plan.ranker.reason(item.tier)}\n`);
  }
  return 0;
}

/** @param {Configuration} config */
function loadPlan(config) {
  const store = new Store(config.dataPath);
  const framework = config.detectFramework(store.baseline?.framework);
  if (!framework) throw new FrontrunError(`cannot tell the test framework; set framework in ${config.file}.`);
  return Plan.load(config, { framework });
}

/**
 * The known tests, from the history and the coverage map.
 * @param {Plan} plan
 * @returns {Item[]}
 */
function testItems(plan) {
  return [...plan.knownTests()].flatMap(([file, keys]) =>
    keys.map((key) => {
      const sortKey = plan.ranker.sortKey(key, file);
      return { id: key, tier: sortKey[0], sortKey };
    }),
  );
}

/**
 * Test files, each ranked by its best known test.
 * @param {Plan} plan
 * @returns {Item[]}
 */
function fileItems(plan) {
  const config = plan.config;
  const known = plan.knownTests();
  const files = new Set([...config.existingTestFiles(plan.framework), ...known.keys(), ...plan.changes.testFiles]);
  return [...files]
    .filter((file) => existsSync(path.join(config.root, file)))
    .map((file) => {
      const sortKey = plan.fileKey(file, known);
      return { id: file, tier: sortKey[0], sortKey };
    });
}

/**
 * Describes the data, the changes, and what `FRONTRUN_ONLY=likely` would run.
 * @param {string[]} args
 * @param {{ out: Output, env: NodeJS.ProcessEnv, root: string }} io
 */
function status(args, { out, env, root }) {
  parse(args, {});
  const config = Configuration.load({ root, env });
  const plan = loadPlan(config);
  const lines = [`Data: ${config.relativeDir ?? config.dataPath}.`, `Framework: ${plan.framework}.`, `Baseline: ${baselineText(plan.store)}.`, `History: ${historyText(plan)}.`];
  const changes = plan.changes;
  if (!changes.problem) {
    lines.push(`Changes: ${count(changes.paths.length, "file")} changed, ${count(changes.affected.size, "test")} ${changes.affected.size === 1 ? "covers" : "cover"} changed lines, ${count(changes.testFiles.size, "test file")} changed.`);
  }
  const reason = plan.fullReason;
  lines.push(reason ? `Likely: every test, because ${reason}.` : "Likely: tests that cover changed lines, are in changed test files, or failed recently.");
  out.write(`${lines.join("\n")}\n`);
  return 0;
}

/** @param {Store} store */
function baselineText(store) {
  const problem = store.baselineProblem;
  if (problem) return `none, because ${problem}`;
  const data = /** @type {import("./core/store.js").Baseline} */ (store.baseline);
  return `${String(data.sha).slice(0, 12)} from ${data.time} with Node.js ${data.node}, ${count(data.tests, "test")}`;
}

/** @param {Plan} plan */
function historyText(plan) {
  const keys = Object.keys(plan.store.history);
  const failed = keys.filter((key) => plan.ranker.failed(key)).length;
  return `${count(keys.length, "test")}, ${failed} failed recently`;
}

/**
 * @param {number} number
 * @param {string} noun
 */
function count(number, noun) {
  return `${number} ${noun}${number === 1 ? "" : "s"}`;
}

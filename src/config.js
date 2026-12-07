import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { findFiles, GlobList } from "./glob.js";
import { FrontrunError } from "./log.js";

export const FRAMEWORKS = ["vitest", "jest", "mocha"];
export const SCOPES = ["likely", "affected"];
const KEYS = ["dir", "record", "failed_runs", "ignore", "full_run", "framework", "test_files"];
const TRUE_VALUES = ["1", "true", "yes", "on"];
const FALSE_VALUES = ["0", "false", "no", "off"];
const EXTENSIONS = "{js,mjs,cjs,jsx,ts,mts,cts,tsx}";
export const DEFAULT_TEST_FILES = {
  vitest: [`**/*.{test,spec}.${EXTENSIONS}`],
  jest: [`**/__tests__/**/*.${EXTENSIONS}`, `**/*.{test,spec}.${EXTENSIONS}`],
  mocha: [`**/*.{test,spec}.${EXTENSIONS}`],
};
export const DEFAULT_IGNORE = ["**/*.md", "docs/**/*"];
export const DEFAULT_FILE = "frontrun.config.json";
export const DEFAULT_DIR = "node_modules/.cache/frontrun";
export const DEFAULT_FULL_RUN = [
  "package.json",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lock",
  "bun.lockb",
  ".nvmrc",
  ".node-version",
  ".babelrc*",
  "babel.config.*",
  "tsconfig*.json",
  "vite.config.*",
  "vitest.config.*",
  "vitest.workspace.*",
  "jest.config.*",
  ".mocharc*",
];

/** @typedef {"vitest" | "jest" | "mocha"} Framework */
/** @typedef {"likely" | "affected"} Scope */

/** Settings from `frontrun.config.json` and the environment. */
export class Configuration {
  /**
   * Loads `frontrun.config.json`, or the file `FRONTRUN_CONFIG` names, then the environment.
   * @param {{ root?: string, env?: NodeJS.ProcessEnv }} [options]
   */
  static load({ root = process.cwd(), env = process.env } = {}) {
    const named = present(env.FRONTRUN_CONFIG) ? env.FRONTRUN_CONFIG : undefined;
    const config = new Configuration({ root, file: named ?? DEFAULT_FILE });
    const file = path.resolve(config.root, config.file);
    if (existsSync(file)) {
      /** @type {unknown} */
      let data;
      try {
        data = JSON.parse(readFileSync(file, "utf8"));
      } catch (error) {
        throw new FrontrunError(`${config.file} is not valid JSON: ${/** @type {Error} */ (error).message}.`);
      }
      config.apply(data, config.file);
    } else if (named) {
      throw new FrontrunError(`${config.file} does not exist.`);
    }
    return config.applyEnv(env);
  }

  /** @param {{ root?: string, file?: string }} [options] */
  constructor({ root = process.cwd(), file = DEFAULT_FILE } = {}) {
    this.root = path.resolve(root);
    this.file = this.relative(file) ?? path.resolve(this.root, file);
    this.dir = DEFAULT_DIR;
    this.enabled = true;
    this.record = true;
    this.failedRuns = 1;
    this.ignore = new GlobList(DEFAULT_IGNORE);
    this.fullRun = new GlobList(DEFAULT_FULL_RUN);
    /** @type {Framework | undefined} */
    this.framework = undefined;
    /** @type {GlobList | undefined} */
    this.testFileGlobs = undefined;
    /** @type {Scope | undefined} */
    this.only = undefined;
  }

  /**
   * Applies settings from an object such as the contents of `frontrun.config.json`.
   * @param {unknown} data
   * @param {string} [source]
   */
  apply(data, source = "the configuration") {
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new FrontrunError(`${source} must be an object.`);
    for (const [key, value] of Object.entries(data)) {
      if (!KEYS.includes(key)) throw new FrontrunError(`${source} has an unknown key ${key}.`);
      this.set(key, value);
    }
    return this;
  }

  /**
   * Applies `FRONTRUN`, `FRONTRUN_RECORD`, `FRONTRUN_DIR`, `FRONTRUN_FAILED_RUNS`, and `FRONTRUN_ONLY`.
   * @param {NodeJS.ProcessEnv} env
   */
  applyEnv(env) {
    if (present(env.FRONTRUN)) this.enabled = boolean(env.FRONTRUN, "FRONTRUN");
    if (present(env.FRONTRUN_RECORD)) this.record = boolean(env.FRONTRUN_RECORD, "FRONTRUN_RECORD");
    if (present(env.FRONTRUN_DIR)) this.set("dir", env.FRONTRUN_DIR);
    if (present(env.FRONTRUN_FAILED_RUNS)) this.set("failed_runs", env.FRONTRUN_FAILED_RUNS);
    if (present(env.FRONTRUN_ONLY)) {
      const only = /** @type {string} */ (env.FRONTRUN_ONLY);
      if (!SCOPES.includes(only)) throw new FrontrunError(`FRONTRUN_ONLY must be ${SCOPES.join(" or ")}, not ${JSON.stringify(only)}.`);
      this.only = /** @type {Scope} */ (only);
    }
    return this;
  }

  /**
   * @param {string} key
   * @param {unknown} value
   */
  set(key, value) {
    switch (key) {
      case "dir":
        if (typeof value !== "string" || value === "") throw new FrontrunError("dir must be a path.");
        this.dir = value;
        break;
      case "record":
        this.record = flag(value, "record");
        break;
      case "failed_runs": {
        const number = typeof value === "string" && /^\s*\d+\s*$/.test(value) ? Number(value) : value;
        if (typeof number !== "number" || !Number.isInteger(number) || number < 1) {
          throw new FrontrunError(`failed_runs must be a whole number of at least 1, not ${JSON.stringify(value)}.`);
        }
        this.failedRuns = number;
        break;
      }
      case "ignore":
        this.ignore = globs(value, "ignore");
        break;
      case "full_run":
        this.fullRun = globs(value, "full_run");
        break;
      case "framework":
        if (value !== null && !FRAMEWORKS.includes(/** @type {string} */ (value))) {
          throw new FrontrunError(`framework must be ${FRAMEWORKS.join(", ")}, not ${JSON.stringify(value)}.`);
        }
        this.framework = value === null ? undefined : /** @type {Framework} */ (value);
        break;
      default:
        this.testFileGlobs = value === null ? undefined : globs(value, "test_files");
    }
  }

  /**
   * The test file globs of a framework.
   * @param {Framework | undefined} [framework]
   */
  testFiles(framework = this.framework) {
    return this.testFileGlobs ?? new GlobList(framework ? DEFAULT_TEST_FILES[framework] : []);
  }

  /** The absolute path of the data directory. */
  get dataPath() {
    return path.resolve(this.root, this.dir);
  }

  /** The data directory relative to the root, or undefined outside it. */
  get relativeDir() {
    return this.relative(this.dataPath);
  }

  /** Whether this run may record coverage. */
  records() {
    return this.enabled && this.record;
  }

  /**
   * The framework set in configuration, else the recorded one, else the one in `package.json`.
   * @param {string} [recorded]
   * @returns {Framework | undefined}
   */
  detectFramework(recorded) {
    if (this.framework) return this.framework;
    if (recorded && FRAMEWORKS.includes(recorded)) return /** @type {Framework} */ (recorded);
    /** @type {Record<string, Record<string, string>>} */
    let pkg;
    try {
      pkg = JSON.parse(readFileSync(path.join(this.root, "package.json"), "utf8"));
    } catch {
      return undefined;
    }
    const dependencies = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
    return /** @type {Framework | undefined} */ (FRAMEWORKS.find((name) => name in dependencies));
  }

  /** @param {string} file */
  ignored(file) {
    return this.underData(file) || this.ignore.match(file);
  }

  /**
   * Whether a change to the path means every test, as for the configuration file itself.
   * @param {string} file
   */
  fullRunFile(file) {
    return file === this.file || this.fullRun.match(file);
  }

  /**
   * @param {string} file
   * @param {Framework | undefined} [framework]
   */
  testFile(file, framework = this.framework) {
    return this.testFiles(framework).match(file);
  }

  /**
   * Test files that exist, relative to the root.
   * @param {Framework | undefined} [framework]
   */
  existingTestFiles(framework = this.framework) {
    const dir = this.relativeDir;
    return findFiles(this.root, this.testFiles(framework), dir ? [dir] : []);
  }

  /**
   * A path relative to the root with forward slashes, or undefined outside the root.
   * @param {string | undefined} file
   */
  relative(file) {
    if (!file) return undefined;
    const relative = path.relative(this.root, path.resolve(this.root, file));
    if (relative === "" || relative.startsWith("..") || path.isAbsolute(relative)) return undefined;
    return relative.split(path.sep).join("/");
  }

  /** @param {string} file */
  underData(file) {
    const dir = this.relativeDir;
    return dir !== undefined && (file === dir || file.startsWith(`${dir}/`));
  }
}

/** @param {string | undefined} value */
function present(value) {
  return value !== undefined && value !== "";
}

/**
 * @param {string | undefined} value
 * @param {string} name
 */
function boolean(value, name) {
  const text = String(value).toLowerCase();
  if (TRUE_VALUES.includes(text)) return true;
  if (FALSE_VALUES.includes(text)) return false;
  throw new FrontrunError(`${name} must be 1 or 0, not ${JSON.stringify(value)}.`);
}

/**
 * @param {unknown} value
 * @param {string} name
 */
function flag(value, name) {
  if (typeof value === "boolean") return value;
  return boolean(String(value), name);
}

/**
 * @param {unknown} value
 * @param {string} name
 */
function globs(value, name) {
  const list = Array.isArray(value) ? value : [value];
  if (!list.every((glob) => typeof glob === "string" && glob !== "")) throw new FrontrunError(`${name} must be a list of globs.`);
  try {
    return new GlobList(list);
  } catch (error) {
    throw new FrontrunError(`${name} has an invalid glob: ${/** @type {Error} */ (error).message}`);
  }
}

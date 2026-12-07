import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { frameworks } from "../src/frameworks/index.js";

export const ROOT = path.resolve(import.meta.dirname, "..");
export const BIN = path.join(ROOT, "bin", "frontrun.js");
export const BAD_CONFIG = { "frontrun.config.json": "[]" };

/**
 * How the tests run a framework.
 * @typedef {object} Runner
 * @property {string[]} command The arguments that start the runner with Node.js.
 * @property {Record<string, string>} files The project of the shared scenario.
 * @property {(source: string) => string} math Makes the scenario's source file a module.
 * @property {string[]} args The arguments of the shared scenario.
 */

/** Each framework in the registry, with what test/frameworks/<name>.js says about running it. */
export const RUNNERS = /** @type {Record<string, Runner>} */ (
  Object.fromEntries(await Promise.all(Object.keys(frameworks).map(async (name) => [name, (await import(`./frameworks/${name}.js`)).default])))
);

/** @type {string[]} */
const created = [];

/**
 * Creates a temporary Git repository with the files, and links Frontrun and the runners into its node_modules.
 * @param {Record<string, string>} files
 * @param {{ link?: string[], commit?: boolean }} [options]
 */
export function fixture(files, { link = [], commit = true } = {}) {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "frontrun-test-")));
  created.push(dir);
  write(dir, { ".gitignore": "node_modules/\ncoverage/\n", ...files });
  mkdirSync(path.join(dir, "node_modules"), { recursive: true });
  symlinkSync(ROOT, path.join(dir, "node_modules", "frontrun"), "dir");
  for (const name of link) symlinkSync(path.join(ROOT, "node_modules", name), path.join(dir, "node_modules", name), "dir");
  git(dir, "init", "-q", "-b", "main");
  if (commit) commitAll(dir);
  return dir;
}

/** Removes the fixtures this process created. */
export function cleanup() {
  for (const dir of created.splice(0)) rmSync(dir, { recursive: true, force: true });
}

/**
 * Writes files relative to a directory.
 * @param {string} dir
 * @param {Record<string, string>} files
 */
export function write(dir, files) {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
}

/**
 * @param {string} dir
 * @param {...string} args
 */
export function git(dir, ...args) {
  const result = spawnSync("git", ["-c", "user.email=frontrun@example.com", "-c", "user.name=Frontrun", "-c", "commit.gpgsign=false", ...args], { cwd: dir, encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
  return result.stdout;
}

/**
 * Commits every file.
 * @param {string} dir
 * @param {string} [message]
 */
export function commitAll(dir, message = "Change.") {
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "--allow-empty", "-m", message);
}

/** The environment without Frontrun's variables or the Node.js test runner's context. */
export function cleanEnv() {
  /** @type {NodeJS.ProcessEnv} */
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith("FRONTRUN") && key !== "NODE_TEST_CONTEXT" && !key.startsWith("VITEST") && key !== "JEST_WORKER_ID" && key !== "MOCHA_WORKER_ID") env[key] = value;
  }
  return { ...env, FORCE_COLOR: "0", NO_COLOR: "1", CI: "1" };
}

/**
 * Runs Node.js with arguments in a directory.
 * @param {string} dir
 * @param {string[]} args
 * @param {NodeJS.ProcessEnv} [env]
 */
export function node(dir, args, env = {}) {
  const result = spawnSync(process.execPath, args, { cwd: dir, encoding: "utf8", env: { ...cleanEnv(), ...env } });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, output: result.stdout + result.stderr };
}

/**
 * Runs a test runner in a fixture.
 * @param {string} runner
 * @param {string} dir
 * @param {string[]} [args]
 * @param {NodeJS.ProcessEnv} [env]
 */
export function runTests(runner, dir, args = [], env = {}) {
  return node(dir, [...RUNNERS[runner].command, ...args], env);
}

/**
 * Runs the frontrun command in a fixture.
 * @param {string} dir
 * @param {string[]} args
 * @param {NodeJS.ProcessEnv} [env]
 */
export function frontrun(dir, args, env = {}) {
  return node(dir, [BIN, ...args], env);
}

/**
 * The data Frontrun saved in a fixture.
 * @param {string} dir
 */
export function data(dir) {
  const base = path.join(dir, "node_modules", ".cache", "frontrun");
  /** @param {string} name */
  const read = (name) => {
    try {
      return JSON.parse(readFileSync(path.join(base, name), "utf8"));
    } catch {
      return undefined;
    }
  };
  /** @type {any} */
  let coverage;
  try {
    coverage = JSON.parse(gunzipSync(readFileSync(path.join(base, "coverage.json.gz"))).toString("utf8"));
  } catch {
    coverage = undefined;
  }
  return { baseline: read("baseline.json"), history: read("history.json"), coverage };
}

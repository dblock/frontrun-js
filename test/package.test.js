import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { access, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, before, test } from "node:test";

const root = resolve(import.meta.dirname, "..");
/** @type {string} */
let workspace;
/** @type {string} */
let archive;

/**
 * @param {string} command
 * @param {string[]} args
 * @param {string} cwd
 */
function run(command, args, cwd) {
  return execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

/**
 * Runs npm. Windows cannot spawn the npm.cmd shim without a shell, so it runs npm's CLI script with Node.js.
 *
 * @param {string[]} args
 * @param {string} cwd
 */
function npm(args, cwd) {
  if (process.platform !== "win32") return run("npm", args, cwd);
  const cli = process.env.npm_execpath ?? join(dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js");
  return run(process.execPath, [cli, ...args], cwd);
}

before(async () => {
  workspace = await mkdtemp(join(tmpdir(), "frontrun-package-"));
  // An empty PACKAGE_ARCHIVE is treated as unset and packs a fresh archive.
  const provided = process.env.PACKAGE_ARCHIVE?.trim();
  if (provided) {
    archive = resolve(provided);
  } else {
    // Pack into an empty directory and take the only archive, rather than parsing `npm pack --json`,
    // whose shape differs between npm 11 and npm 12.
    const destination = join(workspace, "pack");
    await mkdir(destination);
    npm(["pack", "--pack-destination", destination], root);
    const archives = (await readdir(destination)).filter((name) => name.endsWith(".tgz"));
    assert.equal(archives.length, 1, `npm pack must produce one archive, found: ${archives.join(", ")}`);
    archive = join(destination, archives[0]);
  }
});

after(async () => {
  if (workspace) await rm(workspace, { recursive: true, force: true });
});

test("archive contains only the published files", () => {
  const files = run("tar", ["-tzf", archive], root).trim().split(/\r?\n/u).sort();
  assert.deepEqual(
    files,
    [
      "bin/frontrun.js",
      "CHANGELOG.md",
      "LICENSE",
      "package.json",
      "README.md",
      "src/changes.js",
      "src/cli.js",
      "src/config.js",
      "src/git.js",
      "src/glob.js",
      "src/index.js",
      "src/jest.js",
      "src/jest/reporter.js",
      "src/jest/sequencer.js",
      "src/jest/setup.cjs",
      "src/log.js",
      "src/mocha.js",
      "src/plan.js",
      "src/ranker.js",
      "src/recorder.cjs",
      "src/run.js",
      "src/selection.js",
      "src/session.js",
      "src/store.js",
      "src/vitest.js",
      "src/vitest/setup.js",
      "types/changes.d.ts",
      "types/cli.d.ts",
      "types/config.d.ts",
      "types/git.d.ts",
      "types/glob.d.ts",
      "types/index.d.ts",
      "types/jest.d.ts",
      "types/jest/reporter.d.ts",
      "types/jest/sequencer.d.ts",
      "types/jest/setup.d.cts",
      "types/log.d.ts",
      "types/mocha.d.ts",
      "types/plan.d.ts",
      "types/ranker.d.ts",
      "types/recorder.d.cts",
      "types/run.d.ts",
      "types/selection.d.ts",
      "types/session.d.ts",
      "types/store.d.ts",
      "types/vitest.d.ts",
      "types/vitest/setup.d.ts",
    ]
      .map((file) => `package/${file}`)
      .sort(),
  );
});

test("installed archive exposes the entry point and types", async () => {
  const consumer = join(workspace, "consumer");
  await mkdir(consumer);
  await writeFile(join(consumer, "package.json"), JSON.stringify({ name: "consumer", private: true, type: "module" }));
  npm(["install", "--no-audit", "--no-fund", archive], consumer);
  const manifest = JSON.parse(await readFile(join(consumer, "node_modules", "frontrun", "package.json"), "utf8"));
  const script = "import { version } from 'frontrun'; console.log(version);";
  assert.equal(run(process.execPath, ["--input-type=module", "-e", script], consumer).trim(), manifest.version);
  await access(join(consumer, "node_modules", "frontrun", manifest.exports["."].types));
});

// Runs after the test above, which installs the archive. The runners are optional peers, so this
// checks only what works without them; test/runners.test.js runs each integration with its runner.
test("installed archive exposes the integrations and the command", async () => {
  const consumer = join(workspace, "consumer");
  const script = [
    "const jest = await import('frontrun/jest');",
    "const config = jest.default({ testEnvironment: 'node' });",
    "console.log(config.testSequencer.endsWith('sequencer.js'), config.reporters.length);",
    "for (const name of ['frontrun/vitest', 'frontrun/jest/sequencer', 'frontrun/jest/reporter', 'frontrun/jest/setup', 'frontrun/mocha']) import.meta.resolve(name);",
  ].join("\n");
  assert.equal(run(process.execPath, ["--input-type=module", "-e", script], consumer).trim(), "true 2");
  const manifest = JSON.parse(await readFile(join(consumer, "node_modules", "frontrun", "package.json"), "utf8"));
  const bin = join(consumer, "node_modules", "frontrun", manifest.bin.frontrun);
  assert.equal(run(process.execPath, [bin, "--version"], consumer).trim(), manifest.version);
});

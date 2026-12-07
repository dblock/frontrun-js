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
  assert.deepEqual(files, [
    "package/CHANGELOG.md",
    "package/LICENSE",
    "package/README.md",
    "package/package.json",
    "package/src/index.js",
    "package/types/index.d.ts",
  ]);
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

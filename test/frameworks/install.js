import { spawnSync } from "node:child_process";
import { frameworks } from "../../src/frameworks/index.js";

// Installs one version of a framework's runner over the locked one, for the version jobs in CI: node test/frameworks/install.js <framework> <version>. It ignores peer dependencies because npm 10 fails on the locked Vitest 5 with Vitest 4 otherwise.
const [name, version] = process.argv.slice(2);
if (!name || !version || !Object.hasOwn(frameworks, name)) {
  process.stderr.write(`Usage: node test/frameworks/install.js <${Object.keys(frameworks).join("|")}> <version>.\n`);
  process.exit(2);
}
const { default: setup } = await import(`./${name}.js`);
const result = spawnSync("npm", ["install", "--no-save", "--no-audit", "--no-fund", "--legacy-peer-deps", ...setup.install(version)], { stdio: "inherit", shell: process.platform === "win32" });
process.exit(result.status ?? 1);

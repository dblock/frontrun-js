import { spawnSync } from "node:child_process";
import { frameworks } from "../../src/frameworks/index.js";

// Installs the oldest supported version of every framework over the locked ones, for the compatibility job in CI.
const setups = await Promise.all(Object.keys(frameworks).map((name) => import(`./${name}.js`)));
const packages = setups.flatMap((setup) => setup.default.oldest);
const result = spawnSync("npm", ["install", "--no-save", "--no-audit", "--no-fund", ...packages], { stdio: "inherit" });
process.exit(result.status ?? 1);

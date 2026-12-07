import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { frameworks } from "../src/frameworks/index.js";
import { ROOT } from "./helpers.js";

const manifest = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));

test("the registry has every folder in src/frameworks", () => {
  const folders = readdirSync(path.join(ROOT, "src", "frameworks"), { withFileTypes: true }).filter((entry) => entry.isDirectory());
  assert.deepEqual(folders.map((entry) => entry.name).sort(), Object.keys(frameworks).sort());
});

for (const [name, descriptor] of Object.entries(frameworks)) {
  test(`${name} has an export, optional peer dependencies, tests, and a workflow`, () => {
    const entry = manifest.exports[`./${name}`];
    assert.ok(existsSync(path.join(ROOT, entry.default)), entry.default);
    assert.ok(entry.default.startsWith(`./src/frameworks/${name}/`), entry.default);
    assert.ok(entry.types.startsWith(`./types/frameworks/${name}/`), entry.types);
    for (const dependency of descriptor.packages) {
      assert.ok(manifest.peerDependencies[dependency], dependency);
      assert.equal(manifest.peerDependenciesMeta[dependency]?.optional, true, dependency);
    }
    for (const file of [`test/frameworks/${name}.js`, `test/frameworks/${name}.test.js`, `.github/workflows/test-${name}.yml`]) {
      assert.ok(existsSync(path.join(ROOT, file)), file);
    }
  });
}

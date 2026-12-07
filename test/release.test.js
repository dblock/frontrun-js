import assert from "node:assert/strict";
import { readFile, readdir, symlink } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// npm-package-release requires Node.js ^22.14.0 || ^24 || >=26; Frontrun itself supports 22.12.
const [major, minor] = process.versions.node.split(".").map(Number);
const supported = (major === 22 && minor >= 14) || major === 24 || major >= 26;

test("the release configuration publishes the validated archive and prepares the next version", { skip: !supported && "npm-package-release requires Node.js 22.14" }, async (t) => {
  const { ReleaseTestProject } = await import("npm-package-release/testing");
  const { createReleaseWorkflow } = await import("../npr.config.js");
  const project = await ReleaseTestProject.create();
  t.after(() => project.dispose());
  const root = fileURLToPath(new URL("../", import.meta.url));
  await project.copyFiles(root, ["README.md", "LICENSE", "tsconfig.json", "test/package.test.js"]);
  // A glob makes copyFiles walk the whole checkout, which races with npm pack regenerating types/ in package.test.js.
  const sources = [];
  for (const directory of ["bin", "src"]) {
    for (const file of await readdir(join(root, directory), { recursive: true })) {
      if (/\.c?js$/u.test(file)) sources.push(`${directory}/${file.split(/[\\/]/u).join("/")}`);
    }
  }
  await project.copyFiles(root, sources);
  // The release workflow installs dependencies before npr runs, so the fixture uses this checkout's.
  // Git does not apply a "node_modules/" pattern to a link, so ignore the name itself.
  await symlink(join(root, "node_modules"), join(project.cwd, "node_modules"), "junction");
  await project.write(".gitignore", "node_modules\ntypes/\n*.tgz\n");
  await project.write("CHANGELOG.md", ["# Changelog", "", "## 0.1.0 (Next)", "", "- Exercise the release workflow.", "- Your contribution here.", ""].join("\n"));
  const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  await project.write(
    "package.json",
    JSON.stringify({
      ...manifest,
      version: "0.1.0",
      scripts: { ...manifest.scripts, test: "node --check src/index.js", lint: "node --check src/cli.js" },
    }),
  );
  await project.commit();
  const released = "0.1.0";
  const workflow = createReleaseWorkflow(project.services);
  const prepared = await workflow.prepare({ ...project.options, version: released });
  assert.equal(await project.publisher.view(manifest.name, released), null);
  const result = await workflow.run({ ...project.options, version: released, env: prepared.runtime.env });
  assert.equal(result.verification, "verified");
  const notes = await project.remoteFile(`v${released}`, "CHANGELOG.md");
  assert.match(notes, /^## 0\.1\.0 \(\d{4}\/\d{2}\/\d{2}\)$/mu);
  assert.doesNotMatch(notes, /Your contribution here/u);
  assert.equal(JSON.parse(await project.remoteFile(`v${released}`, "package.json")).version, released);
  assert.match(await project.remoteFile("master", "CHANGELOG.md"), /^## 0\.1\.1 \(Next\)\n\n- Your contribution here\./mu);
  assert.equal(JSON.parse(await project.remoteFile("master", "package.json")).version, "0.1.1");
  const archive = await readFile(project.publisher.archive(manifest.name, released));
  assert.deepEqual(archive, await readFile(project.host.archive(manifest.name, released)));
  assert.equal(result.artifacts.length, 1);
  assert.deepEqual(archive, await readFile(join(project.artifacts, result.artifacts[0].filename)));
  assert.equal(await project.git("status", "--porcelain"), "");
});

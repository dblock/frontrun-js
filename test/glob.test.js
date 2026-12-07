import assert from "node:assert/strict";
import { after, test } from "node:test";
import { findFiles, GlobList, globToRegExp } from "../src/core/glob.js";
import { cleanup, fixture } from "./helpers.js";

after(cleanup);

/**
 * @param {string} glob
 * @param {string} file
 */
const matches = (glob, file) => globToRegExp(glob).test(file);

test("matches stars within a directory and globstars across directories", () => {
  assert.ok(matches("*.md", "README.md"));
  assert.ok(!matches("*.md", "docs/README.md"));
  assert.ok(matches("**/*.md", "README.md"));
  assert.ok(matches("**/*.md", "docs/a/README.md"));
  assert.ok(matches("docs/**/*", "docs/a/b.txt"));
  assert.ok(!matches("docs/**/*", "src/docs.js"));
  assert.ok(matches("docs/**", "docs/a/b.txt"));
  assert.ok(matches("a/**/b.js", "a/b.js"));
  assert.ok(matches("a/**/b.js", "a/x/y/b.js"));
  assert.ok(matches("a**b", "axxb"));
  assert.ok(!matches("a**b", "ax/xb"));
});

test("matches question marks, braces, classes, and escapes", () => {
  assert.ok(matches("?.js", "a.js"));
  assert.ok(!matches("?.js", "ab.js"));
  assert.ok(matches("**/*.{test,spec}.{js,ts}", "src/a.spec.ts"));
  assert.ok(!matches("**/*.{test,spec}.js", "src/a.js"));
  assert.ok(matches("[ab].js", "b.js"));
  assert.ok(!matches("[!ab].js", "b.js"));
  assert.ok(matches("[!ab].js", "c.js"));
  assert.ok(matches("a[.js", "a[.js"));
  assert.ok(matches("\\*.js", "*.js"));
  assert.ok(!matches("\\*.js", "a.js"));
  assert.ok(matches("a+(b).js", "a+(b).js"));
  assert.ok(matches(".babelrc*", ".babelrc.json"));
  assert.ok(matches("a,b}", "a,b}"));
});

test("rejects unclosed braces", () => {
  assert.throws(() => globToRegExp("{a,b"), { message: "{a,b has an unclosed brace." });
});

test("finds files that match, skipping node_modules, .git, and other directories", () => {
  const dir = fixture({ "a.test.js": "", "src/b.test.js": "", "src/c.js": "", "data/d.test.js": "", "node_modules/e.test.js": "" }, { commit: false });
  assert.deepEqual(findFiles(dir, new GlobList(["**/*.test.js"]), ["data"]), ["a.test.js", "src/b.test.js"]);
  assert.deepEqual(findFiles(`${dir}/missing`, new GlobList(["**/*"])), []);
});

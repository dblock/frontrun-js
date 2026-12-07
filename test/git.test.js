import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { Git, parseDiff } from "../src/core/git.js";
import { FrontrunError } from "../src/core/log.js";
import { cleanup, commitAll, fixture, git, write } from "./helpers.js";

after(cleanup);

test("parses changed, added, deleted, and binary files", () => {
  const text = [
    "diff --git a/src/a.js b/src/a.js",
    "index 1..2 100644",
    "--- a/src/a.js",
    "+++ b/src/a.js",
    "@@ -2 +2 @@ function a() {",
    "-  return 1;",
    "+  return 2;",
    "@@ -5,0 +6,2 @@",
    "+// one",
    "+// two",
    "diff --git a/src/b.js b/src/b.js",
    "new file mode 100644",
    "@@ -0,0 +1 @@",
    "+b",
    "diff --git a/src/c.js b/src/c.js",
    "deleted file mode 100644",
    "@@ -1 +0,0 @@",
    "-c",
    "diff --git a/logo.png b/logo.png",
    "Binary files a/logo.png and b/logo.png differ",
    "",
  ].join("\n");
  assert.deepEqual(parseDiff(text), [
    {
      path: "src/a.js",
      status: "modified",
      hunks: [
        { oldStart: 2, oldCount: 1, removed: ["  return 1;"], added: ["  return 2;"] },
        { oldStart: 5, oldCount: 0, removed: [], added: ["// one", "// two"] },
      ],
    },
    { path: "src/b.js", status: "added", hunks: [{ oldStart: 0, oldCount: 0, removed: [], added: ["b"] }] },
    { path: "src/c.js", status: "deleted", hunks: [{ oldStart: 1, oldCount: 1, removed: ["c"], added: [] }] },
    { path: "logo.png", status: "binary", hunks: [] },
  ]);
});

test("reads the repository", () => {
  const dir = fixture({ "src/a.js": "a\n", "sub/b.js": "b\n" });
  const repo = new Git(dir);
  assert.ok(repo.available());
  const sha = /** @type {string} */ (repo.head());
  assert.match(sha, /^[0-9a-f]{40}$/);
  assert.ok(repo.clean());
  assert.ok(repo.commit(sha));
  assert.ok(repo.ensureCommit(sha));
  write(dir, { "src/a.js": "A\n", "new.js": "" });
  assert.ok(!repo.clean());
  assert.ok(!repo.clean(["src"]));
  assert.ok(repo.clean(["src", "new.js"]));
  assert.deepEqual(repo.untracked(), ["new.js"]);
  assert.deepEqual(repo.diff(sha).map((file) => file.path), ["src/a.js"]);
  assert.deepEqual(new Git(path.join(dir, "sub")).untracked(), []);
  write(dir, { "sub/b.js": "B\n" });
  assert.deepEqual(new Git(path.join(dir, "sub")).diff(sha).map((file) => file.path), ["b.js"]);
  assert.ok(!repo.commit("0".repeat(40)));
  assert.ok(!repo.ensureCommit("0".repeat(40)));
  assert.throws(() => repo.diff("nope"), (error) => error instanceof FrontrunError && error.message === "git diff nope failed.");
});

test("fetches a missing commit from origin", () => {
  const origin = fixture({ "a.js": "a\n" });
  const clone = `${origin}-clone`;
  git(path.dirname(origin), "clone", "-q", `file://${origin}`, clone);
  write(origin, { "a.js": "b\n" });
  commitAll(origin);
  const sha = git(origin, "rev-parse", "HEAD").trim();
  const repo = new Git(clone);
  try {
    assert.ok(!repo.commit(sha));
    assert.ok(repo.ensureCommit(sha));
    assert.ok(repo.commit(sha));
  } finally {
    rmSync(clone, { recursive: true, force: true });
  }
});

test("is not available outside a repository", () => {
  const dir = fixture({}, { commit: false });
  rmSync(path.join(dir, ".git"), { recursive: true });
  const repo = new Git(dir);
  assert.equal(repo.available(), false);
  assert.equal(repo.available(), false);
  assert.equal(repo.head(), undefined);
  assert.equal(repo.clean(), false);
  assert.deepEqual(repo.untracked(), []);
});

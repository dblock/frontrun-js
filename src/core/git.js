import { spawnSync } from "node:child_process";
import { FrontrunError } from "./log.js";

/**
 * Lines removed from the old file at oldStart, and lines added in their place.
 * @typedef {{ oldStart: number, oldCount: number, removed: string[], added: string[] }} Hunk
 */
/**
 * A file's change.
 * @typedef {{ path: string, status: "added" | "deleted" | "modified" | "binary", hunks: Hunk[] }} FileDiff
 */

/** Runs the Git commands Frontrun needs, in the project root. */
export class Git {
  /** @param {string} root */
  constructor(root) {
    this.root = root;
    /** @type {boolean | undefined} */
    this.isAvailable = undefined;
  }

  available() {
    if (this.isAvailable === undefined) {
      const { out, ok } = this.git("rev-parse", "--is-inside-work-tree");
      this.isAvailable = ok && out.trim() === "true";
    }
    return this.isAvailable;
  }

  head() {
    const { out, ok } = this.git("rev-parse", "HEAD");
    return ok ? out.trim() : undefined;
  }

  /**
   * Whether the working tree under the root has no changes, ignoring the given paths.
   * @param {string[]} [exclude]
   */
  clean(exclude = []) {
    const { out, ok } = this.git("status", "--porcelain", "--untracked-files=all", "--", ".", ...exclude.map((file) => `:(exclude)${file}`));
    return ok && out === "";
  }

  /**
   * Whether the commit exists locally, after fetching it from origin when it does not.
   * @param {string} sha
   */
  ensureCommit(sha) {
    return this.commit(sha) || (this.git("fetch", "--quiet", "--depth=1", "origin", sha).ok && this.commit(sha));
  }

  /**
   * The changes from a commit to the working tree, numbered by the lines of that commit.
   * @param {string} sha
   */
  diff(sha) {
    const { out, ok } = this.git("diff", "-U0", "--no-renames", "--no-color", "--no-ext-diff", "--relative", "--src-prefix=a/", "--dst-prefix=b/", sha, "--");
    if (!ok) throw new FrontrunError(`git diff ${sha} failed.`);
    return parseDiff(out);
  }

  /** Files Git does not track and does not ignore. */
  untracked() {
    const { out, ok } = this.git("ls-files", "--others", "--exclude-standard", "-z");
    return ok ? out.split("\0").filter(Boolean) : [];
  }

  /** @param {string} sha */
  commit(sha) {
    return this.git("cat-file", "-e", `${sha}^{commit}`).ok;
  }

  /** @param {string[]} args */
  git(...args) {
    const result = spawnSync("git", ["-c", "core.quotepath=off", ...args], { cwd: this.root, encoding: "utf8", maxBuffer: 1 << 30 });
    return { out: result.stdout ?? "", ok: result.status === 0 };
  }
}

/**
 * Parses `git diff -U0` output.
 * @param {string} text
 * @returns {FileDiff[]}
 */
export function parseDiff(text) {
  /** @type {FileDiff[]} */
  const files = [];
  let inHunk = false;
  for (const line of text.split("\n")) {
    const header = /^diff --git a\/(.*) b\/(.*)$/.exec(line);
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+\d+(?:,\d+)? @@/.exec(line);
    const file = files.at(-1);
    if (header) {
      files.push({ path: header[2], status: "modified", hunks: [] });
      inHunk = false;
    } else if (hunk && file) {
      file.hunks.push({ oldStart: Number(hunk[1]), oldCount: Number(hunk[2] ?? "1"), removed: [], added: [] });
      inHunk = true;
    } else if (inHunk && file) {
      const current = /** @type {Hunk} */ (file.hunks.at(-1));
      if (line.startsWith("-")) current.removed.push(line.slice(1));
      if (line.startsWith("+")) current.added.push(line.slice(1));
    } else if (file) {
      if (line.startsWith("new file mode")) file.status = "added";
      else if (line.startsWith("deleted file mode")) file.status = "deleted";
      else if (line.startsWith("Binary files ")) file.status = "binary";
    }
  }
  return files;
}

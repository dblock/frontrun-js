import { readdirSync } from "node:fs";
import path from "node:path";

/** The extensions of JavaScript and TypeScript files, as a glob group. */
export const EXTENSIONS = "{js,mjs,cjs,jsx,ts,mts,cts,tsx}";
const SPECIAL = /[.+^$()|\\/]/;

/**
 * Converts a glob to a regular expression that matches whole relative paths with forward slashes. `**` matches any number of directories, `*` and `?` stay within one directory, `{a,b}` matches alternatives, and `[...]` matches a class. Dots match like other characters.
 * @param {string} glob
 * @returns {RegExp}
 */
export function globToRegExp(glob) {
  let source = "";
  let braces = 0;
  for (let index = 0; index < glob.length; index++) {
    const char = glob[index];
    if (char === "*") {
      if (glob[index + 1] === "*") {
        const start = index === 0 || glob[index - 1] === "/";
        const end = index + 2 === glob.length || glob[index + 2] === "/";
        if (start && end) {
          if (index + 2 === glob.length) {
            source += ".*";
          } else {
            source += "(?:.*/)?";
          }
          index += 2;
          continue;
        }
        index++;
      }
      source += "[^/]*";
    } else if (char === "?") {
      source += "[^/]";
    } else if (char === "[") {
      const close = glob.indexOf("]", index + 2);
      if (close === -1) {
        source += "\\[";
        continue;
      }
      let body = glob.slice(index + 1, close).replaceAll("\\", "\\\\");
      if (body.startsWith("!")) body = `^${body.slice(1)}`;
      source += `[${body}]`;
      index = close;
    } else if (char === "{") {
      braces++;
      source += "(?:";
    } else if (char === "}" && braces > 0) {
      braces--;
      source += ")";
    } else if (char === "," && braces > 0) {
      source += "|";
    } else if (char === "\\" && index + 1 < glob.length) {
      index++;
      source += escape(glob[index]);
    } else {
      source += escape(char);
    }
  }
  if (braces > 0) throw new Error(`${glob} has an unclosed brace.`);
  return new RegExp(`^${source}$`);
}

/** @param {string} char */
function escape(char) {
  return SPECIAL.test(char) || "*?[]{},".includes(char) ? `\\${char}` : char;
}

/** Matches relative paths against a list of globs. */
export class GlobList {
  /** @param {string[]} globs */
  constructor(globs) {
    this.globs = globs;
    this.patterns = globs.map(globToRegExp);
  }

  /** @param {string} file */
  match(file) {
    return this.patterns.some((pattern) => pattern.test(file));
  }
}

/**
 * Files under a root that match a list of globs, relative to the root, sorted. Skips `node_modules`, `.git`, and the given directories.
 * @param {string} root
 * @param {GlobList} globs
 * @param {string[]} [skip] Directories relative to the root.
 * @returns {string[]}
 */
export function findFiles(root, globs, skip = []) {
  const skipped = new Set(skip);
  /** @type {string[]} */
  const files = [];
  /** @param {string} dir */
  const walk = (dir) => {
    /** @type {import("node:fs").Dirent[]} */
    let entries;
    try {
      entries = readdirSync(path.join(root, dir), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const relative = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules" && entry.name !== ".git" && !skipped.has(relative)) walk(relative);
      } else if (entry.isFile() && globs.match(relative)) {
        files.push(relative);
      }
    }
  };
  walk("");
  return files.sort();
}

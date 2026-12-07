"use strict";

// Records the lines each test runs from V8's precise coverage. This file is CommonJS so that Jest's sandbox can load it without a transform, and it keeps its state on the `node:inspector` module, which every Jest test file in a worker shares.

const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const inspector = require("node:inspector");
const path = require("node:path");
const { fileURLToPath, pathToFileURL } = require("node:url");
const { threadId } = require("node:worker_threads");

const STATE = Symbol.for("frontrun.recorder");
const MAX_EDITS = 2000;
const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const DIGITS = new Map([...BASE64].map((char, index) => [char, index]));

/** @typedef {{ startOffset: number, endOffset: number, count: number }} Range */
/** @typedef {{ functionName: string, ranges: Range[], isBlockCoverage: boolean }} FunctionCoverage */
/** @typedef {{ scriptId: string, url: string, functions: FunctionCoverage[] }} ScriptCoverage */
/** @typedef {Map<string, Set<number>>} LineSets Executed line numbers by path relative to the root. */
/** @typedef {(functions: FunctionCoverage[], out: LineSets) => void} Mapper */
/** @typedef {{ lines: number[][], sources: (string | undefined)[] }} SourceMap */

/** Takes V8's precise coverage in this thread and maps it to the lines of the project's files. */
class Recorder {
  /** @param {{ root: string, exclude?: string[] }} options */
  constructor({ root, exclude = [] }) {
    this.root = path.resolve(root);
    this.prefix = this.root + path.sep;
    this.exclude = exclude.map((dir) => path.resolve(dir) + path.sep);
    /** @type {Map<string, Mapper | undefined>} */
    this.mappers = new Map();
    /** @type {ScriptCoverage[]} */
    this.raw = [];
    this.v8dir = process.env.NODE_V8_COVERAGE || undefined;
    this.session = new inspector.Session();
    this.session.connect();
    this.post("Debugger.enable");
    this.post("Profiler.enable");
    this.post("Profiler.startPreciseCoverage", { callCount: true, detailed: true });
  }

  /**
   * Posts an inspector message. A session in the same thread answers before `post` returns.
   * @param {string} method
   * @param {object} [params]
   * @returns {any}
   */
  post(method, params) {
    /** @type {Error | null} */
    let failure = null;
    /** @type {any} */
    let response;
    this.session.post(method, params, (error, result) => {
      failure = error;
      response = result;
    });
    if (failure) throw failure;
    return response;
  }

  /**
   * The project lines run since the previous take. Taking resets V8's counters.
   * @returns {LineSets}
   */
  take() {
    const { result } = /** @type {{ result: ScriptCoverage[] }} */ (this.post("Profiler.takePreciseCoverage"));
    /** @type {LineSets} */
    const lines = new Map();
    for (const script of result) {
      if (this.v8dir && toPath(script.url)) this.raw.push(script);
      this.mapper(script)?.(script.functions, lines);
    }
    return lines;
  }

  /** Writes the coverage taken so far to `NODE_V8_COVERAGE`, so that tools such as c8 still count what each take reset. */
  flushRaw() {
    if (!this.v8dir || this.raw.length === 0) return;
    const result = this.raw.map((script) => ({ ...script, url: script.url.startsWith("file:") ? script.url : pathToFileURL(/** @type {string} */ (toPath(script.url))).href }));
    this.raw = [];
    fs.mkdirSync(this.v8dir, { recursive: true });
    fs.writeFileSync(path.join(this.v8dir, `coverage-frontrun-${process.pid}-${threadId}-${randomUUID()}.json`), JSON.stringify({ result }));
  }

  /**
   * The path of a file relative to the root, or undefined outside the root, in `node_modules`, or in an excluded directory.
   * @param {string} file
   */
  relative(file) {
    if (!file.startsWith(this.prefix) || this.exclude.some((dir) => file.startsWith(dir))) return undefined;
    const relative = file.slice(this.prefix.length).split(path.sep).join("/");
    return relative.split("/").includes("node_modules") ? undefined : relative;
  }

  /**
   * The mapper of a script, created once per script.
   * @param {ScriptCoverage} script
   */
  mapper(script) {
    if (!this.mappers.has(script.scriptId)) {
      /** @type {Mapper | undefined} */
      let mapper;
      try {
        mapper = this.createMapper(script);
      } catch {
        mapper = undefined;
      }
      this.mappers.set(script.scriptId, mapper);
    }
    return this.mappers.get(script.scriptId);
  }

  /** @param {ScriptCoverage} script */
  createMapper({ scriptId, url }) {
    const file = toPath(url);
    const relative = file && this.relative(file);
    if (!file || !relative) return undefined;
    const { scriptSource } = this.post("Debugger.getScriptSource", { scriptId });
    const map = readSourceMap(scriptSource, file);
    if (map) return sourceMapMapper(scriptSource, map, (source) => this.relative(source));
    const disk = fs.readFileSync(file, "utf8");
    return lineMapper(scriptSource, relative, disk === scriptSource ? undefined : alignLines(scriptSource, disk));
  }
}

/**
 * The file path of a script URL, or undefined for scripts that are not files.
 * @param {string} url
 */
function toPath(url) {
  const bare = url.replace(/[?#].*$/, "");
  if (bare.startsWith("file:")) return fileURLToPath(bare);
  return path.isAbsolute(bare) ? bare : undefined;
}

/**
 * The parts of a script that ran, as sorted `[start, end)` offsets, from V8's nested ranges, where the innermost range gives the count.
 * @param {FunctionCoverage[]} functions
 * @returns {[number, number][]}
 */
function executedSegments(functions) {
  const ranges = functions.flatMap((fn) => fn.ranges).sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
  /** @type {[number, number][]} */
  const segments = [];
  /** @type {Range[]} */
  const stack = [];
  let cursor = 0;
  /**
   * @param {number} end
   * @param {number} count
   */
  const emit = (end, count) => {
    if (end > cursor && count > 0) {
      const last = segments.at(-1);
      if (last && last[1] === cursor) last[1] = end;
      else segments.push([cursor, end]);
    }
    cursor = Math.max(cursor, end);
  };
  for (const range of ranges) {
    while (stack.length > 0 && /** @type {Range} */ (stack.at(-1)).endOffset <= range.startOffset) {
      const top = /** @type {Range} */ (stack.pop());
      emit(top.endOffset, top.count);
    }
    const top = stack.at(-1);
    if (top) emit(range.startOffset, top.count);
    else cursor = Math.max(cursor, range.startOffset);
    stack.push(range);
  }
  while (stack.length > 0) {
    const top = /** @type {Range} */ (stack.pop());
    emit(top.endOffset, top.count);
  }
  return segments;
}

/**
 * The offset at which each line starts.
 * @param {string} source
 */
function lineStarts(source) {
  const starts = [0];
  for (let index = source.indexOf("\n"); index !== -1; index = source.indexOf("\n", index + 1)) starts.push(index + 1);
  return starts;
}

/**
 * The index of the line that holds an offset.
 * @param {number[]} starts
 * @param {number} offset
 */
function lineOf(starts, offset) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (starts[middle] <= offset) low = middle;
    else high = middle - 1;
  }
  return low;
}

/**
 * The parts of each line that ran and are not whitespace, as `[line index, start column, end column]`.
 * @param {string} source
 * @param {number[]} starts
 * @param {[number, number][]} segments
 * @returns {[number, number, number][]}
 */
function spans(source, starts, segments) {
  /** @type {[number, number, number][]} */
  const result = [];
  for (const [start, end] of segments) {
    for (let line = lineOf(starts, start); line < starts.length && starts[line] < end; line++) {
      const lineStart = starts[line];
      const lineEnd = line + 1 < starts.length ? starts[line + 1] : source.length;
      let from = Math.max(start, lineStart);
      let to = Math.min(end, lineEnd);
      while (from < to && /\s/.test(source[from])) from++;
      while (to > from && /\s/.test(source[to - 1])) to--;
      if (from < to) result.push([line, from - lineStart, to - lineStart]);
    }
  }
  return result;
}

/**
 * @param {LineSets} out
 * @param {string} file
 * @param {number} line
 */
function addLine(out, file, line) {
  let lines = out.get(file);
  if (!lines) out.set(file, (lines = new Set()));
  lines.add(line);
}

/**
 * Maps a script's lines to the lines of its file, directly or through an alignment.
 * @param {string} source
 * @param {string} file
 * @param {((line: number) => number[]) | undefined} alignment
 * @returns {Mapper}
 */
function lineMapper(source, file, alignment) {
  const starts = lineStarts(source);
  return (functions, out) => {
    for (const [line] of spans(source, starts, executedSegments(functions))) {
      if (!alignment) addLine(out, file, line + 1);
      else for (const target of alignment(line)) addLine(out, file, target);
    }
  };
}

/**
 * Maps a script's executed columns to original lines through its source map.
 * @param {string} source
 * @param {SourceMap} map
 * @param {(file: string) => string | undefined} relative
 * @returns {Mapper}
 */
function sourceMapMapper(source, map, relative) {
  const starts = lineStarts(source);
  const targets = map.sources.map((file) => (file ? relative(file) : undefined));
  return (functions, out) => {
    for (const [line, start, end] of spans(source, starts, executedSegments(functions))) {
      const entries = map.lines[line];
      if (!entries) continue;
      /** @param {number} index */
      const add = (index) => {
        const target = targets[entries[index + 1]];
        if (target) addLine(out, target, entries[index + 2] + 1);
      };
      let active = -1;
      for (let index = 0; index < entries.length; index += 3) {
        if (entries[index] <= start) active = index;
        else if (entries[index] < end) add(index);
        else break;
      }
      if (active >= 0) add(active);
    }
  };
}

/**
 * Reads the source map that a script's `sourceMappingURL` comment names, inline or in a file.
 * @param {string} source
 * @param {string} file
 * @returns {SourceMap | undefined}
 */
function readSourceMap(source, file) {
  const reference = [...source.matchAll(/\/\/[#@] sourceMappingURL=(\S+)/g)].at(-1)?.[1];
  if (!reference) return undefined;
  let text;
  let base = file;
  try {
    if (reference.startsWith("data:")) {
      const comma = reference.indexOf(",");
      const data = reference.slice(comma + 1);
      text = reference.slice(0, comma).endsWith(";base64") ? Buffer.from(data, "base64").toString("utf8") : decodeURIComponent(data);
    } else {
      base = path.resolve(path.dirname(file), decodeURIComponent(reference));
      text = fs.readFileSync(base, "utf8");
    }
    const map = JSON.parse(text);
    if (typeof map.mappings !== "string" || !Array.isArray(map.sources)) return undefined;
    return { lines: decodeMappings(map.mappings), sources: map.sources.map((/** @type {unknown} */ name) => resolveSource(name, map.sourceRoot, base)) };
  } catch {
    return undefined;
  }
}

/**
 * The file path of a source map source, or undefined for sources that are not files.
 * @param {unknown} name
 * @param {unknown} sourceRoot
 * @param {string} base
 */
function resolveSource(name, sourceRoot, base) {
  if (typeof name !== "string") return undefined;
  const full = typeof sourceRoot === "string" && sourceRoot !== "" ? `${sourceRoot.replace(/\/$/, "")}/${name}` : name;
  if (full.startsWith("file:")) return fileURLToPath(full);
  if (path.isAbsolute(full)) return path.normalize(full);
  if (/^[a-z][a-z0-9+.-]*:/i.test(full)) return undefined;
  return path.resolve(path.dirname(base), full);
}

/**
 * Decodes source map mappings into, for each generated line, a flat list of generated column, source index, and original line.
 * @param {string} mappings
 * @returns {number[][]}
 */
function decodeMappings(mappings) {
  /** @type {number[][]} */
  const lines = [[]];
  let source = 0;
  let original = 0;
  let column = 0;
  let index = 0;
  while (index < mappings.length) {
    const char = mappings[index];
    if (char === ";") {
      lines.push([]);
      column = 0;
      index++;
      continue;
    }
    if (char === ",") {
      index++;
      continue;
    }
    /** @type {number[]} */
    const fields = [];
    while (index < mappings.length && mappings[index] !== "," && mappings[index] !== ";") {
      let value = 0;
      let shift = 0;
      let digit;
      do {
        digit = DIGITS.get(mappings[index++]);
        if (digit === undefined) throw new Error("The source map has invalid mappings.");
        value += (digit & 31) * 2 ** shift;
        shift += 5;
      } while (digit & 32);
      fields.push(value % 2 === 1 ? -(value - 1) / 2 : value / 2);
    }
    column += fields[0];
    const line = /** @type {number[]} */ (lines.at(-1));
    if (fields.length >= 4) {
      source += fields[1];
      original += fields[2];
      line.push(column, source, original);
    } else {
      line.push(column, -1, -1);
    }
  }
  return lines;
}

/**
 * Aligns a transformed script's lines with its file's lines, for transforms such as Vitest's that keep most lines but give no source map. An unmatched line maps to every line of the matching gap, so the result can include more lines, never fewer. Returns a function from a script line index to file line numbers.
 * @param {string} generated
 * @param {string} disk
 * @returns {(line: number) => number[]}
 */
function alignLines(generated, disk) {
  /** @param {string} text */
  const normalize = (text) => text.split(/\r?\n/).map((line) => line.trim().replace(/;+$/, "").trimEnd());
  const a = normalize(generated);
  const b = normalize(disk);
  const pairs = matchLines(a, b);
  if (!pairs) {
    const all = b.flatMap((line, index) => (line === "" ? [] : [index + 1]));
    return () => all;
  }
  /** @type {number[][]} */
  const map = Array.from({ length: a.length }, () => []);
  let previousA = -1;
  let previousB = -1;
  for (const [indexA, indexB] of [...pairs, [a.length, b.length]]) {
    const gap = [];
    for (let line = previousB + 1; line < indexB; line++) gap.push(line + 1);
    for (let line = previousA + 1; line < indexA; line++) map[line] = gap;
    if (indexA < a.length) map[indexA] = [indexB + 1];
    previousA = indexA;
    previousB = indexB;
  }
  return (line) => map[line] ?? [];
}

/**
 * The matching line pairs of a shortest edit script, or undefined when there are too many edits.
 * @param {string[]} a
 * @param {string[]} b
 * @returns {[number, number][] | undefined}
 */
function matchLines(a, b) {
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < a.length - prefix && suffix < b.length - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;
  const middle = myers(a.slice(prefix, a.length - suffix), b.slice(prefix, b.length - suffix));
  if (!middle) return undefined;
  /** @type {[number, number][]} */
  const pairs = [];
  for (let index = 0; index < prefix; index++) pairs.push([index, index]);
  for (const [indexA, indexB] of middle) pairs.push([indexA + prefix, indexB + prefix]);
  for (let index = suffix; index > 0; index--) pairs.push([a.length - index, b.length - index]);
  return pairs;
}

/**
 * Myers' shortest edit script, as matching pairs, or undefined past MAX_EDITS edits.
 * @param {string[]} a
 * @param {string[]} b
 * @returns {[number, number][] | undefined}
 */
function myers(a, b) {
  const max = a.length + b.length;
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  /** @type {Int32Array[]} */
  const trace = [];
  for (let d = 0; d <= Math.min(max, MAX_EDITS); d++) {
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? v[offset + k + 1] : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < a.length && y < b.length && a[x] === b[y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= a.length && y >= b.length) {
        trace.push(v.slice(offset - d - 1, offset + d + 2));
        return backtrack(trace, a.length, b.length);
      }
    }
    trace.push(v.slice(offset - d - 1, offset + d + 2));
  }
  return undefined;
}

/**
 * Walks Myers' trace back from the end. `trace[d]` holds `v[k]` for k from -d-1 to d+1.
 * @param {Int32Array[]} trace
 * @param {number} x
 * @param {number} y
 * @returns {[number, number][]}
 */
function backtrack(trace, x, y) {
  /** @type {[number, number][]} */
  const pairs = [];
  for (let d = trace.length - 1; d > 0; d--) {
    const previous = trace[d - 1];
    /** @param {number} k */
    const at = (k) => previous[k + d];
    const k = x - y;
    const previousK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const previousX = at(previousK);
    const previousY = previousX - previousK;
    while (x > previousX && y > previousY) {
      x--;
      y--;
      pairs.push([x, y]);
    }
    x = previousX;
    y = previousY;
  }
  while (x > 0 && y > 0) {
    x--;
    y--;
    pairs.push([x, y]);
  }
  return pairs.reverse();
}

/**
 * Converts line sets to sorted arrays.
 * @param {LineSets} lines
 * @returns {Record<string, number[]>}
 */
function toObject(lines) {
  return Object.fromEntries([...lines].map(([file, set]) => [file, [...set].sort((a, b) => a - b)]));
}

/**
 * Adds one set of lines to another.
 * @param {LineSets} target
 * @param {LineSets} source
 */
function mergeLines(target, source) {
  for (const [file, lines] of source) {
    const existing = target.get(file);
    if (existing) for (const line of lines) existing.add(line);
    else target.set(file, new Set(lines));
  }
}

/** Attributes coverage to the tests of one test file at a time, and writes a shard per file for the main process to merge. */
class Tracker {
  /**
   * @param {Recorder} recorder
   * @param {string} dir
   */
  constructor(recorder, dir) {
    this.recorder = recorder;
    this.dir = dir;
    /** @type {LineSets} */
    this.shared = new Map();
    /** @type {Map<string, LineSets>} */
    this.tests = new Map();
  }

  /** Starts a test file, dropping what ran before it, such as another file's leftovers. */
  begin() {
    this.recorder.take();
    this.shared = new Map();
    this.tests = new Map();
  }

  /** Assigns what ran since the previous take to every test of the file, as for hooks and module loading. */
  between() {
    mergeLines(this.shared, this.recorder.take());
  }

  /**
   * Assigns what ran since the previous take to a test.
   * @param {string} key
   */
  test(key) {
    const lines = this.recorder.take();
    const existing = this.tests.get(key);
    if (existing) mergeLines(existing, lines);
    else this.tests.set(key, lines);
  }

  /**
   * Writes the file's shard.
   * @param {string} file The test file, relative to the root.
   * @param {{ focused?: boolean }} [options] Focused means the file has `.only` tests, so some of its tests did not run.
   */
  flush(file, { focused = false } = {}) {
    this.between();
    /** @type {Record<string, { file: string, lines: Record<string, number[]> }>} */
    const tests = {};
    for (const [key, lines] of this.tests) {
      mergeLines(lines, this.shared);
      tests[key] = { file, lines: toObject(lines) };
    }
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(path.join(this.dir, `${process.pid}-${threadId}-${randomUUID()}.json`), JSON.stringify({ file, focused, tests }));
    this.recorder.flushRaw();
    this.shared = new Map();
    this.tests = new Map();
  }
}

/**
 * The tracker of this thread, created on first use with the options the main process passes in `FRONTRUN_RECORDER`, or undefined when that is not set.
 * @param {string | undefined} [value]
 * @returns {Tracker | undefined}
 */
function tracker(value = process.env.FRONTRUN_RECORDER) {
  if (!value) return undefined;
  const holder = /** @type {Record<symbol, Tracker>} */ (/** @type {unknown} */ (inspector));
  if (!holder[STATE]) {
    const options = JSON.parse(value);
    holder[STATE] = new Tracker(new Recorder(options), options.dir);
  }
  return holder[STATE];
}

module.exports = { Recorder, Tracker, tracker, alignLines, decodeMappings, executedSegments, mergeLines, readSourceMap, toObject, toPath };

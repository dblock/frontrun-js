import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { after, test } from "node:test";
import { cleanup, fixture } from "./helpers.js";

after(cleanup);

const require = createRequire(import.meta.url);
const { alignLines, decodeMappings, executedSegments, mergeLines, readSourceMap, toObject, toPath, tracker } = require("../src/core/recorder.cjs");

test("turns script URLs into paths", () => {
  const file = path.resolve("/tmp/a.js");
  assert.equal(toPath(`${pathToFileURL(file)}?v=1#x`), file);
  assert.equal(toPath(file), file);
  assert.equal(toPath("node:fs"), undefined);
  assert.equal(toPath("evalmachine.<anonymous>"), undefined);
});

test("finds the parts of a script that ran, by the innermost range", () => {
  const functions = [
    { ranges: [{ startOffset: 0, endOffset: 100, count: 1 }] },
    { ranges: [{ startOffset: 10, endOffset: 50, count: 1 }, { startOffset: 20, endOffset: 30, count: 0 }] },
    { ranges: [{ startOffset: 60, endOffset: 70, count: 0 }] },
  ];
  assert.deepEqual(executedSegments(functions), [[0, 20], [30, 60], [70, 100]]);
  assert.deepEqual(executedSegments([{ ranges: [{ startOffset: 0, endOffset: 10, count: 0 }] }]), []);
});

test("decodes source map mappings", () => {
  // Line 1: a segment with a source, and one with only a column. Line 2: empty. Line 3: the next original line, and a negative column delta.
  assert.deepEqual(decodeMappings("AAAA,EAAE,C;;AACA,IAAD"), [[0, 0, 0, 2, 0, 0, 3, -1, -1], [], [0, 0, 1, 4, 0, 1]]);
  assert.deepEqual(decodeMappings(""), [[]]);
});

test("reads inline and file source maps", () => {
  const map = { version: 3, sources: ["a.ts"], sourceRoot: "src", mappings: "AAAA" };
  const base64 = `//# sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString("base64")}`;
  const dir = fixture({ "dist/a.js.map": JSON.stringify(map), "dist/bad.js.map": "{" }, { commit: false });
  const file = path.join(dir, "dist", "a.js");
  assert.deepEqual(readSourceMap(`x\n${base64}`, file), { lines: [[0, 0, 0]], sources: [path.join(dir, "dist", "src", "a.ts")] });
  assert.deepEqual(readSourceMap(`//# sourceMappingURL=data:application/json,${encodeURIComponent(JSON.stringify({ ...map, sourceRoot: undefined }))}`, file).sources, [path.join(dir, "dist", "a.ts")]);
  assert.deepEqual(readSourceMap("//# sourceMappingURL=a.js.map", file).sources, [path.join(dir, "dist", "src", "a.ts")]);
  assert.equal(readSourceMap("//# sourceMappingURL=bad.js.map", file), undefined);
  assert.equal(readSourceMap("//# sourceMappingURL=missing.js.map", file), undefined);
  assert.equal(readSourceMap(`//# sourceMappingURL=data:application/json,${encodeURIComponent("{}")}`, file), undefined);
  assert.equal(readSourceMap("x", file), undefined);
});

test("aligns transformed lines with the file", () => {
  const disk = "import { a } from './a';\n\nexport function f() {\n  return a;\n}\n";
  const generated = 'const __vi_import__ = await import("./a");\n\nexport function f() {\n  return __vi_import__.a\n}\n';
  const align = alignLines(generated, disk);
  assert.deepEqual(align(0), [1]);
  assert.deepEqual(align(2), [3]);
  assert.deepEqual(align(3), [4]);
  const same = alignLines("a\nb\nc", "a\nb\nc");
  assert.deepEqual([same(0), same(1), same(2)], [[1], [2], [3]]);
});

test("maps every line when the alignment is too far off", () => {
  const disk = Array.from({ length: 2500 }, (_, index) => `line ${index}`).join("\n");
  const generated = Array.from({ length: 2500 }, (_, index) => `other ${index}`).join("\n");
  const align = alignLines(generated, `${disk}\n`);
  assert.equal(align(0).length, 2500);
  assert.equal(align(7), align(0));
});

test("merges and serializes line sets", () => {
  const target = new Map([["a.js", new Set([2, 1])]]);
  mergeLines(target, new Map([["a.js", new Set([3])], ["b.js", new Set([1])]]));
  assert.deepEqual(toObject(target), { "a.js": [1, 2, 3], "b.js": [1] });
});

test("does not track without a recorder setting", () => {
  assert.equal(tracker(undefined), undefined);
  assert.equal(tracker(""), undefined);
});

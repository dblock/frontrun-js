// Runs in each Vitest worker before each test file, and attributes coverage to its tests when the main process records.
import { createRequire } from "node:module";
import path from "node:path";
import { afterAll, afterEach, beforeEach, expect, inject } from "vitest";

const require = createRequire(import.meta.url);
const { tracker } = require("../../core/recorder.cjs");
// The plugin provides the settings under "frontrun.recorder", and an empty value when the run does not record.
const provided = /** @type {(key: string) => string | undefined} */ (/** @type {unknown} */ (inject))("frontrun.recorder");
const current = tracker(provided === undefined ? process.env.FRONTRUN_RECORDER : provided);

if (current) {
  current.begin();
  /** @type {string | undefined} */
  let file;
  /**
   * The name of a test with its suites, as in "math > adds".
   * @param {{ name: string, file: object, suite?: { name: string, suite?: any } }} task
   */
  const fullName = (task) => {
    const names = [task.name];
    for (let suite = task.suite; suite && suite !== task.file; suite = suite.suite) names.unshift(suite.name);
    return names.join(" > ");
  };
  const relative = (/** @type {string} */ filepath) => path.relative(current.recorder.root, filepath).split(path.sep).join("/");
  beforeEach((context) => {
    file ??= relative(context.task.file.filepath);
    current.between();
  });
  afterEach((context) => {
    current.test(`${file} > ${fullName(context.task)}`);
  });
  afterAll(() => {
    const testPath = expect.getState().testPath;
    file ??= testPath ? relative(testPath) : undefined;
    if (file) current.flush(file);
  });
}

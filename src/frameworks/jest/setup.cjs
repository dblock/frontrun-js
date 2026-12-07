"use strict";

// Runs in Jest's sandbox before each test file, and attributes coverage to its tests when the main process records.

const path = require("node:path");
const { tracker } = require("../../core/recorder.cjs");

// Jest provides its hooks and expect as globals.
const { afterAll, afterEach, beforeEach, expect } = /** @type {any} */ (globalThis);
const current = tracker();

/** Whether the file has `.only` tests. Jest reports the tests these exclude as pending, like skipped tests, and keeps this only in jest-circus's state, which has no public API. */
function focused() {
  const symbol = Object.getOwnPropertySymbols(globalThis).find((key) => key.description === "JEST_STATE_SYMBOL");
  return symbol ? /** @type {any} */ (globalThis)[symbol]?.hasFocusedTests === true : false;
}

if (current) {
  current.begin();
  const relative = (/** @type {string} */ file) => path.relative(current.recorder.root, file).split(path.sep).join("/");
  beforeEach(() => current.between());
  afterEach(() => {
    const { testPath, currentTestName } = expect.getState();
    current.test(`${relative(/** @type {string} */ (testPath))} > ${currentTestName}`);
  });
  afterAll(() => {
    const { testPath } = expect.getState();
    if (testPath) current.flush(relative(testPath), { focused: focused() });
  });
}

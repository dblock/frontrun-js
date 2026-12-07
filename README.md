# Frontrun

[![npm](https://img.shields.io/npm/v/frontrun.svg)](https://www.npmjs.com/package/frontrun) [![Test](https://github.com/dblock/frontrun-js/actions/workflows/test.yml/badge.svg)](https://github.com/dblock/frontrun-js/actions/workflows/test.yml) [![Lint](https://github.com/dblock/frontrun-js/actions/workflows/lint.yml/badge.svg)](https://github.com/dblock/frontrun-js/actions/workflows/lint.yml) [![Package](https://github.com/dblock/frontrun-js/actions/workflows/package.yml/badge.svg)](https://github.com/dblock/frontrun-js/actions/workflows/package.yml) [![Coverage Status](https://coveralls.io/repos/github/dblock/frontrun-js/badge.svg?branch=master)](https://coveralls.io/github/dblock/frontrun-js?branch=master)

Run the JavaScript tests most likely to fail first, based on the code you changed and the tests that failed last time. Frontrun works inside your existing Vitest, Jest, or Mocha run. It is a port of the [Frontrun](https://github.com/dblock/frontrun) Ruby gem.

```text
$ FRONTRUN_ONLY=affected npx vitest run
frontrun: running 1 of 2 test files: 1 covers a changed line.
```

## Installation

Frontrun is not published yet. It will install as a development dependency.

```sh
npm install --save-dev frontrun
```

Frontrun requires Node.js 22.12 or newer, Git, and one of Vitest 3.2 to 5, Jest 30, or Mocha 10 to 12.

## Usage

Add Frontrun to your test runner's configuration, then run your tests as usual. The first full run on a clean working tree records which lines each test runs. Later runs put first the tests that cover lines changed since that run, the tests in new or changed test files, and the tests that failed in the last run.

### Vitest

Add the plugin in `vitest.config.js`.

```js
import { defineConfig } from "vitest/config";
import frontrun from "frontrun/vitest";

export default defineConfig({
  plugins: [frontrun()],
});
```

Vitest runs test files in parallel, so Frontrun orders the files: a file starts earlier when its tests are more likely to fail.

### Jest

Wrap your configuration in `jest.config.js`. It accepts an object or a function that returns one.

```js
const frontrun = require("frontrun/jest").default;

module.exports = frontrun({
  testEnvironment: "node",
});
```

Frontrun adds a setup file, a test sequencer, and a reporter, and keeps your reporters. Like Vitest, Jest runs test files in parallel, so Frontrun orders the files.

### Mocha

Require Frontrun in `.mocharc.json`.

```json
{
  "require": ["frontrun/mocha"]
}
```

Mocha runs tests one at a time, so Frontrun orders the tests themselves, within each suite and file. In `--parallel` mode, Frontrun does nothing.

### Running Only Likely Tests

Set `FRONTRUN_ONLY` to run only some tests, and keep running the whole suite in CI.

- `likely` runs tests that cover changed lines, are in new or changed test files, or failed in the last run.
- `affected` runs tests that cover changed lines or are in new or changed test files, and skips tests that only failed recently.

Frontrun runs every test when it cannot connect a change to tests: when there is no coverage yet, when no test runs a changed line, as in a new source file, or when a file such as `package.json` or the runner's configuration changed. With Vitest and Jest, Frontrun selects whole test files.

```sh
FRONTRUN_ONLY=likely npx jest
```

### Recording

Only a full run of every test, on a clean working tree, that passes, records coverage. A run with a filter such as `-t`, `--grep`, `--shard`, a `file:line` location, `.only`, or `FRONTRUN_ONLY` does not record, and neither does a run with Jest's V8 coverage on. Every run, filtered or not, saves which tests failed.

Vitest 3 and 4 do not report `.only`, so with them a committed `.only` records only the tests that ran. Vitest rejects `.only` in CI unless you pass `--allowOnly`.

Coverage comes from V8, the engine data that `c8` also uses. Source maps, including those of TypeScript, map coverage back to the files you edit.

### Commands

The `frontrun` command shows what the next run would do.

```text
$ npx frontrun status
Data: node_modules/.cache/frontrun.
Framework: vitest.
Baseline: b847bccbab8b from 2026-12-07T05:52:17Z with Node.js 26.13.0, 2 tests.
History: 2 tests, 0 failed recently.
Changes: 1 file changed, 1 test covers changed lines, 0 test files changed.
Likely: tests that cover changed lines, are in changed test files, or failed recently.

$ npx frontrun list --format tests
test/sub.test.js > subtracts
test/add.test.js > add > adds
```

- `frontrun list` writes test files in run order to standard output, one per line.
- `--format tests` writes test names instead, as `<file> > <suite> > <test>`.
- `--only likely` or `--only affected` lists only the tests that `FRONTRUN_ONLY` would run.
- `--explain` writes the reason for each item to standard error, such as `covers a changed line`.
- `frontrun status` describes the recorded data and the current changes.

## Configuration

Frontrun reads `frontrun.config.json` in the project root. Every key is optional.

```json
{
  "dir": "node_modules/.cache/frontrun",
  "record": true,
  "failed_runs": 1,
  "ignore": ["**/*.md", "docs/**/*"],
  "full_run": ["package.json", "package-lock.json", "tsconfig*.json", "vitest.config.*"],
  "framework": "vitest",
  "test_files": ["**/*.{test,spec}.{js,ts}"]
}
```

- `dir` is where Frontrun keeps its data, relative to the project root.
- `record` turns recording coverage on or off. Ordering still uses existing data.
- `failed_runs` is how many recent runs a failed test stays first for.
- `ignore` lists files whose changes don't affect which tests run, such as documentation.
- `full_run` lists files whose changes mean every test runs. The default covers package manifests and lock files, `.nvmrc`, Babel and TypeScript configuration, and each runner's configuration.
- `framework` is the test runner the command reads data for. By default, it is the runner that recorded the data, else the runner in `package.json`.
- `test_files` lists test files. The default is each runner's default pattern.

Environment variables override the file.

- `FRONTRUN=0` turns Frontrun off.
- `FRONTRUN_RECORD=0` turns off recording.
- `FRONTRUN_ONLY=likely` or `affected` runs only some tests.
- `FRONTRUN_DIR` and `FRONTRUN_FAILED_RUNS` set `dir` and `failed_runs`.
- `FRONTRUN_CONFIG` names another configuration file.

## Contributing

See [Contributing](CONTRIBUTING.md), [Design](DESIGN.md), [Releasing](RELEASING.md), [Security](SECURITY.md), [Changelog](CHANGELOG.md), and [Automated Contributor Instructions](AGENTS.md).

## License

[MIT](LICENSE)

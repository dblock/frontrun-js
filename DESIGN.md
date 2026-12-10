# Design

Frontrun orders and selects tests inside a project's own Vitest, Jest, or Mocha run. It is not a test runner, a remote service, or a test sharding tool. It shares its design with [Frontrun for Ruby](https://github.com/dblock/frontrun-rb). See the [README](README.md) and [docs](docs/) for usage, options, and limitations.

## Goals

- Run the tests most likely to fail first: tests that cover changed lines, tests in changed test files, and tests that failed recently.
- Optionally run only those tests, and run every test when a change cannot be connected to tests.
- Record what the next run needs during normal runs, with no separate step to build a coverage map.

## Non-goals

- Running tests, splitting them across machines, or replacing the test runner.
- Storing data anywhere but the project's own directory.

## Runtime

Frontrun supports Node.js 22.12 or newer, the floor of the newest supported Vitest and Mocha. It has no runtime dependencies beyond Node.js and Git. Vitest, Jest, and Mocha are optional peer dependencies.

## Data

Frontrun keeps its data in `node_modules/.cache/frontrun` by default, where tools already keep caches and Git already ignores it.

- `baseline.json` has the commit, framework, Node.js version, time, and data format of the last recorded run.
- `coverage.json.gz` maps each test to the lines it ran, by file.
- `history.json` keeps each test's file, recent results, and duration. A test that ran in a complete run and is gone is removed.

A test's key is its file, relative to the root, and its suite and test titles, joined with ` > `, such as `test/add.test.js > add > adds`. The key is the same in every runner, so the command needs no runner to read the data.

## Recording

The recorder uses V8's precise coverage through `node:inspector` in each worker thread or process, and takes the counts after each test. What ran before the first test or between tests, such as module loading and hooks, belongs to every test of the file. Each worker writes a shard per test file, and the main process merges them when the run ends.

When `NODE_V8_COVERAGE` is set, as by `c8`, the recorder also writes its raw coverage there, so that taking counts does not hide them from `c8`. Jest's own V8 coverage resets the same counters, so Frontrun does not record while it is on.

V8 reports byte offsets in the script that ran. The recorder maps them to lines of the file on disk through the script's source map when it has one, and otherwise by aligning the script's lines with the file's, with a bounded diff, for transforms that keep most lines and give no map, as Vitest's does. An unmatched line maps to every line of its gap, so a test can cover more lines than it ran, never fewer.

Only a full run of a clean working tree records, and it saves the coverage only when every expected test file ran, every test passed, and HEAD did not move. A filtered run, such as with `-t`, `--grep`, `--shard`, `.only`, or `FRONTRUN_ONLY`, saves only results. Recording only clean trees means the coverage always matches a commit that Git can diff against.

## Changes and Ranking

Frontrun diffs the working tree against the baseline commit with `git diff -U0`, and fetches the commit when it is missing. A changed line maps to the tests that ran it, and an added line maps to the tests that ran the line before or after it. A change of only blank or comment lines maps to nothing. A change that maps to no test, a new source file, a file that matches `full_run`, or a missing or unusable baseline makes `FRONTRUN_ONLY` run every test.

Each test gets a tier, then a tiebreak.

1. It covers a changed line and failed recently.
2. It is in a new or changed test file.
3. It covers a changed line.
4. It failed recently.
5. It has no reason to run early.

Within a tier, tests run in a stable pseudo-random order, a CRC-32 of the run's seed and the test's key. A test file ranks by its best test. `likely` selects tiers 1 to 4, and `affected` selects tiers 1 to 3.

## Integrations

The core in `src/core/` knows no runner. Each framework has a folder in `src/frameworks/` with a descriptor of plain data: its title, its packages, its default test files, and its configuration files. The configuration reads the descriptors from `src/frameworks/index.js`. Descriptors import no runner, so the `frontrun` command works whichever runner is installed.

The core has two kinds of session. `Session` orders test files, for runners that run them in workers. `TestSession` orders individual tests, and records them in the same process.

Vitest and Jest run test files in parallel workers, so Frontrun orders and selects files, through a Vitest plugin and sequencer and a Jest sequencer. Each adds a setup file that records in the workers, and a reporter that saves results in the main process. Vitest 3 starts workers with the environment it had before sorting, so the Vitest plugin passes the recorder's settings to workers with `provide` and `inject`. Jest's sequencer receives the global configuration only from Jest 30, and Frontrun needs it to tell a full run from a filtered one, so before Jest 30 the sequencer orders the files and the reporter, which gets the configuration in every version, tells the session whether the run is full before any test runs. The Vitest plugin wraps a custom sequencer, and the Jest helper keeps existing reporters and setup files.

Mocha runs tests in one process, so Frontrun orders and filters the root suite before it runs, through root hooks that report each test to a `TestSession`. Mocha's `--parallel` mode loads root hooks only in workers, so Frontrun does nothing there.

Runners mark partial runs differently. Vitest 5 keeps `.only` as a flag on the test module, and Vitest 2, 3, and 4 keep no trace of it. Jest reports tests excluded by `.only` as pending, like skipped tests, and keeps the flag only in jest-circus's internal state, so the setup file reads that state and treats its absence as no `.only`. Mocha exposes `hasOnly()` on the root suite.

## Supported Runner Versions

Frontrun supports Jest `>=27 <31`, Vitest `>=2.1 <6`, and Mocha `>=10 <13`. The integration code is the same for every version except where a runner changed an interface Frontrun uses. Those differences live in one module per runner, so that the rest reads the same for all versions, and each is listed at the top of that module.

| Runner | Version | Difference | Where |
| --- | --- | --- | --- |
| Jest | 27 to 29 | The sequencer gets no global configuration, nor the project's root. The reporter finishes the session. | `jest/compat.js`, `jest/reporter.js` |
| Jest | 28 and later | `@jest/test-sequencer` can be under `jest-config`, not only `@jest/core`. | `jest/compat.js` |
| Jest | 27 to 29 | The test path filter is `testPathPattern`, not `testPathPatterns`. | `jest/compat.js` |
| Vitest | 2 | Reports with `onFinished` and a task tree, and looks up test files with `globTestSpecs`. | `vitest/legacy.js`, `vitest/compat.js` |
| Vitest | 3.0 | No `configureVitest` hook, so the sequencer adds the reporter. | `vitest/compat.js` |
| Vitest | before 3.2 | Does not serve the setup file from the folder of this package. | `vitest/compat.js` |
| Vitest | 2 to 4 | Keeps no trace of `.only`. | `vitest/plugin.js` |

CI installs each supported version that the lockfile does not into the `versions` matrix of `test.yml`. Add an entry when a new version needs its own code or tests.

## Libraries

Frontrun has no runtime dependencies. Glob matching, source map decoding, and line alignment are small enough to keep in the package, which keeps installation light and avoids version conflicts with the projects that use it. It uses Node.js for the rest: `node:util`'s `parseArgs` for the command, and `node:zlib` for the coverage file and the CRC-32 tiebreak.

Benchmarks use [tinybench](https://github.com/tinylibs/tinybench), a maintained library with no dependencies that reports latency percentiles, instead of hand-written timers. It is a development dependency only.

## Logo

The logo in `assets/logo.svg` is a hand-written SVG adapted from the [Frontrun](https://github.com/dblock/frontrun-rb) Ruby gem's logo, which uses the same MIT license: two chevrons, like a fast-forward button. The red chevron comes first, for the failing tests that run first, and the green one follows, for the tests that pass. The red is the xterm terminal red `#cd0000`, as in the Ruby logo. The square is JavaScript yellow `#f7df1e` instead of dark green, and the green is darkened from `#00cd00` to `#008a00` to stay visible on yellow. Two chevrons with a gap stay legible down to 16 pixels. Edit the SVG directly; no render step is needed. The README links it from the `master` branch by absolute URL, so it also shows on npm, and the package does not include it.

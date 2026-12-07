# How It Works

Each full passing run on a clean working tree records which lines each test runs into `node_modules/.cache/frontrun`. Every run records which tests failed.

The next run starts with the tests most likely to fail, in this order:

- Tests that cover a changed line and failed recently.
- Tests in a new or changed test file.
- Other tests that cover a changed line.
- Other tests that failed recently.

The rest run after them. Changes are everything since the last full passing run: later commits, uncommitted edits, and new files. A test failed recently if it failed in the last run, or in more runs with `failed_runs` in [Configuration](configuration.md).

Within each of these groups, shorter tests run first, and a stable pseudo-random order breaks ties. Without data, the order is the runner's own.

## Runners

- Vitest and Jest run test files in parallel workers, so Frontrun orders test files. A file starts earlier when its most likely test is more likely to fail.
- Mocha runs tests one at a time, so Frontrun orders the tests themselves, within each suite and file, and orders suites and files by their most likely test.

## Coverage

Coverage comes from V8, the engine data that `c8` also uses, and `c8` keeps working. Source maps, including those of TypeScript, map coverage back to the files you edit.

`npx frontrun status` describes the data and the changes. See [Selecting Tests](selecting-tests.md) to run only some tests, and [Limitations](limitations.md) for when Frontrun records nothing.

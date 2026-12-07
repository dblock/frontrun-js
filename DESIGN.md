# Design

Frontrun orders and selects tests inside a project's own Vitest, Jest, or Mocha run. It is not a test runner, a remote service, or a test sharding tool. It ports the design of the [Frontrun](https://github.com/dblock/frontrun) Ruby gem.

## Goals

- Run the tests most likely to fail first: tests that cover changed lines, tests in changed test files, and tests that failed recently.
- Optionally run only those tests, and run every test when a change cannot be connected to tests.
- Record what the next run needs during normal runs, with no separate step to build a coverage map.

## Non-goals

- Running tests, splitting them across machines, or replacing the test runner.
- Storing data anywhere but the project's own directory.

## Runtime

Frontrun supports Node.js 22.12 or newer, the floor of the newest supported Vitest and Mocha. It has no runtime dependencies beyond Node.js and Git. Vitest, Jest, and Mocha are optional peer dependencies.

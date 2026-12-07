# Selecting Tests

By default every test runs, with the ones most likely to fail first. To run fewer, set `FRONTRUN_ONLY` when you run your tests, or print a list with `frontrun list`. With Vitest and Jest, Frontrun selects whole test files.

## Run Tests Likely to Fail

`FRONTRUN_ONLY=likely` runs these tests and no others:

- Tests that cover a changed line.
- Tests in a new or changed test file.
- Tests that failed recently.

```console
$ FRONTRUN_ONLY=likely npx vitest run
frontrun: running 3 of 4 test files: 3 cover changed lines.
```

Use it to check a change before you push, or for a quick first step in CI.

## Run Tests Affected by Your Changes

`FRONTRUN_ONLY=affected` runs these tests and no others:

- Tests that cover a changed line.
- Tests in a new or changed test file.

It leaves out tests that failed recently but have nothing to do with your changes. For example, after you fix a test that failed, `likely` runs it again and `affected` does not, unless your change touches lines it runs.

## Stop at the First Failure

Both selections run the tests most likely to fail first, so stopping at the first failure gives a quick signal: `--bail=1` with Vitest, and `--bail` with Jest and Mocha.

```sh
FRONTRUN_ONLY=likely npx jest --bail
```

Vitest and Jest run several files at once, so a few more tests may finish before they stop.

## When Everything or Nothing Runs

- When nothing picks a test, such as when nothing changed and no test failed recently, no test runs.
- Every test runs when there is no recorded run yet, or when a change is one of these:
  - a new source file;
  - a changed file that is not JavaScript or TypeScript, and that no test loads;
  - a changed line that no test runs;
  - a file in `full_run`, such as `package-lock.json`.

Changes to `ignore` paths, such as Markdown files, never count. Frontrun prints why it runs every test.

## List Tests

`frontrun list` prints the tests in order, for another tool or to see what a run would do.

- It prints test files by default, one per line, or single tests as `<file> > <suite> > <test>` with `--format tests`.
- `--only likely` and `--only affected` pick the same tests as `FRONTRUN_ONLY`.
- `--explain` prints why each test is picked to standard error.

```console
$ npx frontrun list --only likely --explain >/dev/null
test/receipt.test.js  covers a changed line
test/discount.test.js  covers a changed line
test/cart.test.js  covers a changed line
```

`frontrun status` describes the recorded data and the current changes.

```console
$ npx frontrun status
Data: node_modules/.cache/frontrun.
Framework: vitest.
Baseline: 55fc66544de9 from 2026-12-07T13:37:36Z with Node.js 26.13.0, 10 tests.
History: 10 tests, 0 failed recently.
Changes: 1 file changed, 4 tests cover changed lines, 0 test files changed.
Likely: tests that cover changed lines, are in changed test files, or failed recently.
```

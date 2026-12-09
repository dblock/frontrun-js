# Limitations

- Coverage is recorded only by a full passing run on a clean working tree. A run with `FRONTRUN_ONLY`, a filter such as `-t`, `--grep`, `--shard`, or a `file:line` location, `.only`, or a failing run records failures but not coverage.
- With Vitest and Jest, Frontrun orders and selects whole test files, because the runners run files in parallel workers.
- With Mocha, `--parallel` mode turns Frontrun off.
- Jest 27 is the oldest supported version. Jest 27, 28, and 29 do not give their options to the sequencer, so `--seed` does not change how Frontrun breaks ties.
- Jest's V8 coverage, `coverageProvider: "v8"` with coverage on, turns recording off.
- Vitest 2, 3, and 4 do not report `.only`, so with them a committed `.only` records only the tests that ran. Vitest rejects `.only` in CI unless you pass `--allowOnly`.
- A test may be recorded as covering more lines than it ran, such as code that ran between tests, but never fewer. This can run extra tests, never skip one.
- Data stays in the project directory, so a fresh CI checkout has none and runs every test in its usual order. See [GitHub Actions](github-actions.md) to keep it between builds.
- Renaming a test resets its history.

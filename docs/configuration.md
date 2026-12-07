# Configuration

Settings go in `frontrun.config.json` in the project root. To keep them elsewhere, set `FRONTRUN_CONFIG` to the file's path. Every key is optional. These are the defaults, with a Vitest project's test files:

```json
{
  "dir": "node_modules/.cache/frontrun",
  "record": true,
  "failed_runs": 1,
  "ignore": ["**/*.md", "docs/**/*"],
  "framework": "vitest",
  "test_files": ["**/*.{test,spec}.{js,mjs,cjs,jsx,ts,mts,cts,tsx}"]
}
```

- `dir` is where Frontrun keeps its data, relative to the project root.
- `record` turns recording coverage on or off. Ordering still uses existing data.
- `failed_runs` is how many recent runs a failed test stays first for.
- `ignore` lists files whose changes don't affect which tests run, such as documentation.
- `full_run` lists files whose changes mean every test runs. The default covers package manifests and lock files, `.nvmrc`, Babel and TypeScript configuration, and each runner's configuration.
- `framework` is the runner whose data the `frontrun` command reads: `vitest`, `jest`, or `mocha`. By default, it is the runner that recorded the data, else the runner in `package.json`.
- `test_files` lists test files. The default is each runner's default pattern.

Changes to `ignore` paths are ignored. Changes to `full_run` paths, or to the configuration file itself, make `FRONTRUN_ONLY` and `--only` pick every test.

## Environment

| Variable | Effect |
| --- | --- |
| `FRONTRUN=0` | Turns Frontrun off. |
| `FRONTRUN_RECORD=0` | Records failures but not coverage. |
| `FRONTRUN_DIR` | Overrides `dir`. |
| `FRONTRUN_FAILED_RUNS` | Overrides `failed_runs`. |
| `FRONTRUN_CONFIG` | Overrides `frontrun.config.json`. |
| `FRONTRUN_ONLY` | Runs only `likely` or `affected` tests. |

`FRONTRUN=0` runs the suite in its normal order, while `FRONTRUN_RECORD=0` keeps the order but leaves the coverage as it is. An empty value counts as unset.

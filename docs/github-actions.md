# GitHub Actions

## Keeping Data Between Builds

Frontrun keeps its data in `node_modules/.cache/frontrun`. Restore it after `npm ci`, which deletes `node_modules`, and save it after the tests, even when they fail, because those failures run first next time. The plain `actions/cache` action saves only when the job passes, so use its separate restore and save actions.

```yaml
steps:
  - uses: actions/checkout@v7
  - uses: actions/setup-node@v7
    with:
      node-version: 24
      cache: npm
  - run: npm ci
  - uses: actions/cache/restore@v6
    with:
      path: node_modules/.cache/frontrun
      key: frontrun-${{ github.run_id }}-${{ github.run_attempt }}
      restore-keys: frontrun-
  - run: npx vitest run
  - uses: actions/cache/save@v6
    if: always()
    with:
      path: node_modules/.cache/frontrun
      key: frontrun-${{ github.run_id }}-${{ github.run_attempt }}
```

- Each run saves under its own key, because a cache entry cannot be overwritten. The restore step picks the newest entry that starts with `frontrun-`.
- A pull request can restore entries saved on its base branch, so it starts from the last build there.
- A shallow checkout is enough, because Frontrun fetches the commit of the last recorded run when it needs it.
- In a matrix, add the matrix values to both keys, so that each entry keeps its own data.

## Strategies

Each strategy below replaces the test step above. Coverage is recorded only by a run of every test that passes, so every strategy needs some builds that run everything.

### Likely Tests First, Then Everything

This is the strategy in the README, and a good default.

```yaml
- run: npx vitest run --bail=1
  env:
    FRONTRUN_ONLY: likely
- run: npx vitest run
```

The first step runs only the likely tests and stops at the first failure, which fails the job. When they pass, the second step runs everything and records coverage. The likely tests run twice in a passing build, which is the price of a quick signal with a full check behind it.

### Run Everything, Likely Failures First

```yaml
- run: npx vitest run
```

Every build runs every test, and the likely failures come first in the log. Each passing build records coverage. Use this when you want every failure from every build.

### Stop at the First Failure

```yaml
- run: npx vitest run --bail=1
```

A broken build fails soon after the first likely failure runs. A passing build still runs every test and records coverage. A failing build records the failure but not coverage. Use `--bail` with Jest and Mocha.

### Only Likely Tests on Pull Requests

```yaml
- run: npx vitest run
  env:
    FRONTRUN_ONLY: ${{ github.event_name == 'pull_request' && 'likely' || '' }}
```

Pull requests run only the likely tests, and builds of the default branch run everything and record the coverage that pull requests restore. An empty `FRONTRUN_ONLY` counts as unset. A selected run can miss a failure that coverage cannot see, so the build after a merge catches what a pull request missed.

### Sharded Runs

A run with `--shard` records failures but not coverage, so record coverage in a build that runs every test in one job, such as builds of the default branch.

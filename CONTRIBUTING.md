# Contributing

Read [Design](DESIGN.md) and [Automated Contributor Instructions](AGENTS.md) before changing code.

## Setup and Validation

Use Node.js `26.14.0` from `.nvmrc` and npm for development. The package supports Node.js 22.12 or newer. Documentation spelling tools require a newer Node.js, so run lint on the development version. Verify and prefer current stable releases when selecting or updating dependencies, tools, and GitHub Actions, while keeping the package runtime floor separate from development tool requirements.

```sh
npm ci
npm test
npm run lint
npm run test:coverage
npm run package:check
```

Run `npm test` and `npm run lint` before every push, including PR updates. `npm test` already includes the packed-consumer suite; `npm run package:check` runs that suite alone.

`npm run lint` runs three checks:

- `npm run lint:code` lints source and JavaScript examples in Markdown with ESLint.
- `npm run lint:types` type-checks the source and its JSDoc annotations with `tsc --checkJs`.
- `npm run lint:markdown` checks Markdown structure, links, title-case headings, single-line paragraphs, and US English spelling with software terms and the reviewed `.spellcheck.txt`. Fix typos rather than adding them to the vocabulary.

Keep Markdown paragraphs on one source line. Use title case for Markdown headings and for YAML workflow, job, and step display names, preserving proper names, acronyms, identifiers, and expressions. YAML display names are a convention without a checker.

Continuous integration has these conventions:

- Test, Lint, Package, Coverage, and Benchmarks are separate GitHub Actions workflows with least-privilege permissions, npm caching, and a concurrency group that cancels superseded pull request runs.
- Each matrix uses one `matrix.entry` array of explicit inline combinations, without `include` or `exclude`.
- Test runs the core tests on the supported Node.js floor and current releases, and on Windows.
- Each framework has its own workflow, such as Test Mocha in `test-mocha.yml`. It calls `test-framework.yml`, which runs that framework's tests on the development Node.js.
- Test also runs every framework's tests together on Windows, and each framework's tests on the oldest Node.js against every supported version of its runner that the lockfile does not install. The `versions` matrix lists them as exact versions, and `test/frameworks/install.js <framework> <version>` installs one. Add an entry when a new runner version needs its own code or tests, and when the supported range widens.
- Coverage reports to Coveralls, and Benchmarks runs the quick benchmarks.
- Package validates the packed consumer on Linux and macOS. The packed-consumer test lists the archive with `tar` instead of parsing `npm pack --json`, whose output differs between npm 11 and the release workflow's npm 12.
- No Danger checks are configured.

## Tests

Tests live in `test/` and use `node --test`.

- `test/helpers.js` creates temporary Git repositories with linked runners and runs Vitest, Jest, Mocha, and the `frontrun` command in subprocesses with a clean environment.
- `test/frameworks/<name>.test.js` has one framework's tests. It runs the scenario in `test/frameworks/scenario.js`, which is the same for every framework: record, change a line, select, fail, disable, and add a file. Then it covers the runner's own options, such as filters, `.only`, shards, TypeScript, nested suites, and invalid configuration.
- `test/frameworks/<name>.js` has the framework's command, how to install a version of its runner, and the scenario's project.
- `test/frameworks.test.js` checks that each framework has an export, optional peer dependencies, tests, and a workflow.
- The other tests in `test/` cover the core modules and the command, and need no runner. `npm run test:core` runs them alone, and `node --test test/frameworks/<name>.test.js` runs one framework.

`test/package.test.js` packs the real archive with `npm pack`, checks its exact file list, installs it in a temporary consumer, and imports its entry points. Set `PACKAGE_ARCHIVE` to validate an existing archive instead; an empty value packs a fresh one.

`test/release.test.js` runs `createReleaseWorkflow` from `npr.config.js` with npm-package-release's simulated registry and release host against a local Git remote, without publishing. It skips below that tool's Node.js minimum, 22.14.

Add focused behavioral tests for new or fixed behavior, including errors and edge cases, and prefer real runner subprocesses and installed-consumer fixtures over mocks. Aim for coverage close to 100% of runtime code, inspect line and branch coverage with `npm run test:coverage`, and report gaps rather than adding trivial assertions or excluding real code.

## Adding a Framework

1. Create `src/frameworks/<name>/` with the integration and a `descriptor.js`. The descriptor must not import the runner. The `frontrun` command loads it without the runner installed.
2. Use `Session` when the runner orders test files and runs them in workers. Use `TestSession` when it orders individual tests in one process.
3. Add the descriptor to `src/frameworks/index.js`.
4. Add the `./<name>` export and the optional peer dependency to `package.json`.
5. Add `test/frameworks/<name>.js` and `test/frameworks/<name>.test.js`, and list the new files in `test/package.test.js`.
6. Copy `.github/workflows/test-mocha.yml` to `test-<name>.yml`, and change its names.
7. Add a demo in `demos/<name>/`, and document the framework in the README and `docs/`.

## Benchmarks

`bench/index.js` uses [tinybench](https://github.com/tinylibs/tinybench) on generated Git repositories with 100, 1,000, and 5,000 tests, ten per file, each covering ranges of three modules, with three changed lines. A seeded generator makes every run identical. Before timing, it checks that Frontrun finds exactly the tests that ran the changed lines.

- `npm run bench` runs every size for one second per task.
- `npm run bench:quick` runs 100 and 1,000 tests for 200 milliseconds per task. CI runs it in the Benchmarks workflow and posts the table to the job summary, without thresholds, because runners vary.

It measures reading the coverage map, indexing it, loading a plan with `git diff`, ordering test files, aligning lines without a source map, and `frontrun list`. To compare a change, run `npm run bench` on the base and on the change on the same idle machine, several times each, and compare medians.

## Demos

`demos/` has a demo for each runner: a small shop with ten tests. Each demo installs Frontrun from the checkout through a `file:../..` dependency with `install-links=true`, so that Frontrun resolves the demo's own runner. See the [demos](demos/README.md) for the steps.

Each demo's `demo.gif` and `demo.mp4` are recorded with [VHS](https://github.com/charmbracelet/vhs) from its `demo.tape`. When a change alters the demo output, commit it, run `vhs demo.tape` in each demo's folder, and update the output in the demo's README. Frontrun treats an uncommitted recording as a changed file, so record from a clean tree.

## Pull Requests

- Work on a `<username>/<topic>` topic branch, such as `dblock/implementation`, in the main checkout. Use a sibling worktree only for work that runs in parallel.
- Split multiple changes into small stacked PRs, each targeting the branch below it, and register stacks with `gh stack link`.
- Keep each PR to one coherent commit relative to its base. Amend task-owned branches and push with `--force-with-lease`. Never force-push `master`.
- PRs are merged with rebase merges only. Do not merge without approval.
- Update affected documentation.
- Add a changelog entry for features, improvements, and fixes, but not minor typos, as `- [#123](https://github.com/dblock/frontrun-js/pull/123): Description - [@username](https://github.com/username).`, above `- Your contribution here.` in the Next section, oldest first. Verify the PR number after opening and correct the entry if needed.
- Features increment the minor version in the same PR, resetting patch while in `0.x`; keep an unreleased version unchanged. Synchronize `package.json` and `package-lock.json`.
- Use closing issue references, include an AI co-author trailer in AI-assisted commits, and disclose AI authorship in AI-written PR descriptions and comments.

See [Releasing](RELEASING.md).

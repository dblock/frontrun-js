# Installing Frontrun With an Agent

Follow these steps in the project that should use Frontrun.

1. Check the requirements: Node.js 22.12 or newer, Git, and Vitest, Jest, or Mocha. The latest release needs Vitest `>=2.1 <6`, Jest `>=27 <31`, or Mocha `>=10 <13`, but a release published earlier may support fewer versions, so check `peerDependencies` in `node_modules/frontrun/package.json` after installing. Stop and tell the user if one is missing or out of range. Frontrun does nothing with Mocha `--parallel`, so tell the user if the project uses it.
2. Add the `frontrun` package as a development dependency with the project's package manager, such as `npm install --save-dev frontrun`. It is one package for every runner. Do not change other dependencies.
3. Add Frontrun to the runner's configuration, as the [README](../README.md#usage) shows: `plugins: [frontrun()]` from `frontrun/vitest` in `vitest.config.js`, the `frontrun/jest` wrapper around the configuration in `jest.config.js`, or `"require": ["frontrun/mocha"]` in `.mocharc.json`. Keep the project's other settings.
4. Make sure Git ignores the data folder, `node_modules/.cache/frontrun` by default. It is already ignored when `node_modules` is. Check with `git check-ignore node_modules/.cache/frontrun`, and add the folder to `.gitignore` if the project sets `dir` in `frontrun.config.json` or `FRONTRUN_DIR` to another place.
5. Commit the change, then run the full test suite once with `FRONTRUN_ONLY` unset, using the project's own test command, such as `npx vitest run`, `npx jest`, or `npx mocha`. When every test passes, the data folder holds `baseline.json`, `coverage.json.gz`, and `history.json`, and `npx frontrun status` prints a `Baseline:` line. If the run fails, tell the user what it printed, and stop.
6. Add the section below to `AGENTS.md`, or to `CLAUDE.md` if that is the file the project uses, replacing `npx vitest run` with the project's own test command, and commit it.
7. Tell the user what you added, and which command runs only the likely tests.

## Section to Add

```markdown
## Testing With Frontrun

This project uses Frontrun, which runs the tests most likely to fail first.

- While you work, run only the tests your change can affect: `FRONTRUN_ONLY=likely npx vitest run`. Frontrun prints `frontrun: running 3 of 4 test files: 3 cover changed lines.` With Mocha it counts tests, not files. When it cannot connect a change to tests, it runs every test and says why.
- A selected run is fast feedback, not proof. Commit your change, then run the full suite with `FRONTRUN_ONLY` unset before you push.
- Frontrun records what each test runs only during a full passing run on a clean working tree, so the commit and the full run also keep the next selected run accurate.
- Do not delete `node_modules/.cache/frontrun`, and do not set `FRONTRUN=0`.
- Runs that filter tests, such as `-t`, `--grep`, `--shard`, or `.only`, never replace the recorded coverage. They record failures only.
```

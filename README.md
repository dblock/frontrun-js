<img src="https://raw.githubusercontent.com/dblock/frontrun-js/master/assets/logo.svg" alt="Frontrun logo: a red and a green chevron on a yellow square" width="112">

# Frontrun

[![npm](https://img.shields.io/npm/v/frontrun.svg)](https://www.npmjs.com/package/frontrun) [![Test](https://github.com/dblock/frontrun-js/actions/workflows/test.yml/badge.svg)](https://github.com/dblock/frontrun-js/actions/workflows/test.yml) [![Lint](https://github.com/dblock/frontrun-js/actions/workflows/lint.yml/badge.svg)](https://github.com/dblock/frontrun-js/actions/workflows/lint.yml) [![Package](https://github.com/dblock/frontrun-js/actions/workflows/package.yml/badge.svg)](https://github.com/dblock/frontrun-js/actions/workflows/package.yml) [![Coverage Status](https://coveralls.io/repos/github/dblock/frontrun-js/badge.svg?branch=master)](https://coveralls.io/github/dblock/frontrun-js?branch=master)

[Run the JavaScript tests most likely to fail](https://code.dblock.org/2026/12/06/run-the-tests-most-likely-to-fail.html) first, based on the code you changed and the tests that failed last time. For RSpec and Minitest, see [Frontrun for Ruby](https://github.com/dblock/frontrun-rb).

Frontrun drops into Vitest, Jest, and Mocha. Add the package, add it to your runner's configuration, and keep running your tests as before. There is no separate step to build a coverage map, no command that picks the tests, and no service. Each normal run records what the next one needs.

![Frontrun running the likely Mocha tests first](demos/mocha/demo.gif)

The recording breaks a line, runs only the likely tests, then all the tests, and fixes it. With Vitest and Jest, Frontrun selects whole test files. See the [demos](demos/README.md) for Vitest, Jest, and Mocha.

## Installation

Frontrun requires Node.js 22.12 or newer, Git, and one of Vitest `>=2.1 <6`, Jest `>=27 <31`, or Mocha `>=10 <13`.

```sh
npm install --save-dev frontrun
```

## Usage

Add Frontrun to your test runner's configuration.

For Vitest, in `vitest.config.js`:

```js
import { defineConfig } from "vitest/config";
import frontrun from "frontrun/vitest";

export default defineConfig({
  plugins: [frontrun()],
});
```

For Jest, wrap your configuration in `jest.config.js`. It accepts an object or a function that returns one, and keeps your reporters and setup files.

```js
const frontrun = require("frontrun/jest").default;

module.exports = frontrun({
  testEnvironment: "node",
});
```

For Mocha, in `.mocharc.json`:

```json
{
  "require": ["frontrun/mocha"]
}
```

Run your tests as usual. The tests that cover your changes and the tests that failed recently run first. See [How It Works](docs/how-it-works.md).

To run only the tests likely to fail, set `FRONTRUN_ONLY`:

```console
$ FRONTRUN_ONLY=likely npx jest
frontrun: running 3 of 4 test files: 3 cover changed lines.
```

See [Selecting Tests](docs/selecting-tests.md) for the choices, and for listing tests with the `frontrun` command.

## GitHub Actions

Keep `node_modules/.cache/frontrun` between builds, restore it after `npm ci`, and save it even when tests fail. This workflow runs the likely tests first and stops at the first failure. When they pass, it runs everything, which records coverage for the next build.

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
  - run: npx vitest run --bail=1
    env:
      FRONTRUN_ONLY: likely
  - run: npx vitest run
  - uses: actions/cache/save@v6
    if: always()
    with:
      path: node_modules/.cache/frontrun
      key: frontrun-${{ github.run_id }}-${{ github.run_attempt }}
```

See [GitHub Actions](docs/github-actions.md) for how the cache works and for other strategies.

## Configuration

Frontrun needs no configuration. To change where it keeps data, which changes it ignores, and which changes run every test, see [Configuration](docs/configuration.md).

## Install With an Agent

Paste this to a coding agent, such as Claude Code, Codex, or Copilot, to add Frontrun to a project and tell the agent how to use it.

```text
Install Frontrun in this project: read https://raw.githubusercontent.com/dblock/frontrun-js/master/docs/agents.md and follow it.
```

## Documentation

- [How It Works](docs/how-it-works.md)
- [Selecting Tests](docs/selecting-tests.md)
- [Configuration](docs/configuration.md)
- [GitHub Actions](docs/github-actions.md)
- [Limitations](docs/limitations.md)
- [Installing With an Agent](docs/agents.md)
- [Demos](demos/README.md)

## Contributing

See [Contributing](CONTRIBUTING.md), [Design](DESIGN.md), [Releasing](RELEASING.md), [Security](SECURITY.md), [Changelog](CHANGELOG.md), and [Automated Contributor Instructions](AGENTS.md).

## License

[MIT](LICENSE)

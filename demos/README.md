# Demos

Each demo is a small shop with items, a cart, a discount, tax, and a receipt, tested with one runner. It shows Frontrun running the tests most likely to fail first.

- [Vitest](vitest/README.md)
- [Jest](jest/README.md)
- [Mocha](mocha/README.md)

Each demo installs Frontrun from this checkout with `npm install`, through a `file:../..` dependency and `install-links=true` in its `.npmrc`, so that Frontrun resolves the demo's own runner. Frontrun records coverage only from a clean working tree, so run the steps in a clean checkout.

Each demo has a `demo.gif` and a `demo.mp4`, recorded with [VHS](https://github.com/charmbracelet/vhs) from its `demo.tape`. To record them again, commit any changes, then run `vhs demo.tape` in the demo's folder and commit the result.

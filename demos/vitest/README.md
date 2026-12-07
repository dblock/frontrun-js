# Vitest Demo

A small shop with items, a cart, a discount, tax, and a receipt, tested with Vitest. `vitest.config.js` adds the Frontrun plugin, and runs one test file at a time so that the order is easy to follow. The demo shows Frontrun running the tests most likely to fail first.

![Vitest demo](demo.gif)

The recording breaks the discount, runs only the likely tests, then all the tests, and fixes it. It is also an [MP4 video](demo.mp4).

## Setup

Run the demo from this folder, in a clean checkout. It installs Frontrun from the checkout.

```sh
npm install
```

## 1. Record a Baseline

A full passing run of a clean working tree records which lines each test runs.

```console
$ npx vitest run
 RUN  v5.1.2 …/demos/vitest
 ✓ test/cart.test.js > Cart > adds items
 ✓ test/cart.test.js > Cart > adds up prices
 ✓ test/cart.test.js > Cart > discounts large orders
 ✓ test/receipt.test.js > Receipt > lists items
 ✓ test/receipt.test.js > Receipt > totals with discount and tax
 ✓ test/tax.test.js > Tax > charges the rate
 ✓ test/tax.test.js > Tax > rounds to the cent
 ✓ test/discount.test.js > Discount > takes nothing off small orders
 ✓ test/discount.test.js > Discount > takes 10% off orders of 100.00
 ✓ test/discount.test.js > Discount > takes 10% off larger orders
      Tests  10 passed (10)
```

```console
$ npx frontrun status
Data: node_modules/.cache/frontrun.
Framework: vitest.
Baseline: 55fc66544de9 from 2026-12-07T13:37:32Z with Node.js 26.13.0, 10 tests.
History: 10 tests, 0 failed recently.
Changes: 0 files changed, 0 tests cover changed lines, 0 test files changed.
Likely: tests that cover changed lines, are in changed test files, or failed recently.
```

## 2. Break a Line

Make the discount 20% instead of 10%.

```sh
sed -i '' 's|subtotal / 10|subtotal / 5|' src/discount.js
```

On Linux, use `sed -i` without `''`.

`frontrun list` shows what Frontrun picks, and `--explain` prints why to standard error.

```console
$ npx frontrun list --only likely --explain >/dev/null
test/receipt.test.js  covers a changed line
test/discount.test.js  covers a changed line
test/cart.test.js  covers a changed line
```

Run only the likely tests. Vitest runs whole test files in workers, so Frontrun orders and selects test files: the 3 files that cover the changed line run, with all their tests.

```console
$ FRONTRUN_ONLY=likely npx vitest run
 RUN  v5.1.2 …/demos/vitest
frontrun: running 3 of 4 test files: 3 cover changed lines.
 ✓ test/receipt.test.js > Receipt > lists items
 × test/receipt.test.js > Receipt > totals with discount and tax
 ✓ test/discount.test.js > Discount > takes nothing off small orders
 × test/discount.test.js > Discount > takes 10% off orders of 100.00
 × test/discount.test.js > Discount > takes 10% off larger orders
 ✓ test/cart.test.js > Cart > adds items
 ✓ test/cart.test.js > Cart > adds up prices
 × test/cart.test.js > Cart > discounts large orders
      Tests  4 failed | 4 passed (8)
```

Run all the tests. The tests that just failed run first. The working tree has changes, so this run records results but no coverage.

```console
$ npx vitest run
 RUN  v5.1.2 …/demos/vitest
frontrun: the working tree has changes, so no coverage is recorded.
 ✓ test/receipt.test.js > Receipt > lists items
 × test/receipt.test.js > Receipt > totals with discount and tax
 ✓ test/cart.test.js > Cart > adds items
 ✓ test/cart.test.js > Cart > adds up prices
 × test/cart.test.js > Cart > discounts large orders
 ✓ test/discount.test.js > Discount > takes nothing off small orders
 × test/discount.test.js > Discount > takes 10% off orders of 100.00
 × test/discount.test.js > Discount > takes 10% off larger orders
 ✓ test/tax.test.js > Tax > charges the rate
 ✓ test/tax.test.js > Tax > rounds to the cent
      Tests  4 failed | 6 passed (10)
```

## 3. Fix It

Undo the change and run all the tests. The tests that just failed still run first, and pass.

```console
$ git checkout -- src/discount.js
$ npx vitest run
 RUN  v5.1.2 …/demos/vitest
 ✓ test/receipt.test.js > Receipt > lists items
 ✓ test/receipt.test.js > Receipt > totals with discount and tax
 ✓ test/discount.test.js > Discount > takes nothing off small orders
 ✓ test/discount.test.js > Discount > takes 10% off orders of 100.00
 ✓ test/discount.test.js > Discount > takes 10% off larger orders
 ✓ test/cart.test.js > Cart > adds items
 ✓ test/cart.test.js > Cart > adds up prices
 ✓ test/cart.test.js > Cart > discounts large orders
 ✓ test/tax.test.js > Tax > charges the rate
 ✓ test/tax.test.js > Tax > rounds to the cent
      Tests  10 passed (10)
```

## 4. Change a Test

Rename a test. A changed test file runs early, even when it covers no changed line.

```sh
sed -i '' 's/"charges the rate"/"charges 8%"/' test/tax.test.js
```

```console
$ FRONTRUN_ONLY=likely npx vitest run
 RUN  v5.1.2 …/demos/vitest
frontrun: running 1 of 4 test files: 1 is new or changed.
 ✓ test/tax.test.js > Tax > charges 8%
 ✓ test/tax.test.js > Tax > rounds to the cent
      Tests  2 passed (2)
```

## Reset

```sh
git checkout -- .
rm -rf node_modules/.cache/frontrun
```

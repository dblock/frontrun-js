# Jest Demo

A small shop with items, a cart, a discount, tax, and a receipt, tested with Jest. `jest.config.js` wraps the configuration with Frontrun, and runs one test file at a time so that the order is easy to follow. The demo shows Frontrun running the tests most likely to fail first.

![Jest demo](demo.gif)

The recording breaks the discount, runs only the likely tests, then all the tests, and fixes it. It is also an [MP4 video](demo.mp4).

## Setup

Run the demo from this folder, in a clean checkout. It installs Frontrun from the checkout.

```sh
npm install
```

## 1. Record a Baseline

A full passing run of a clean working tree records which lines each test runs.

```console
$ npx jest
PASS test/cart.test.js
  Cart
    ✓ adds items
    ✓ adds up prices
    ✓ discounts large orders
PASS test/discount.test.js
  Discount
    ✓ takes nothing off small orders
    ✓ takes 10% off orders of 100.00
    ✓ takes 10% off larger orders
PASS test/tax.test.js
  Tax
    ✓ charges the rate
    ✓ rounds to the cent
PASS test/receipt.test.js
  Receipt
    ✓ lists items
    ✓ totals with discount and tax
```

```console
$ npx frontrun status
Data: node_modules/.cache/frontrun.
Framework: jest.
Baseline: 55fc66544de9 from 2026-12-07T13:37:37Z with Node.js 26.13.0, 10 tests.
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
test/discount.test.js  covers a changed line
test/receipt.test.js  covers a changed line
test/cart.test.js  covers a changed line
```

Run only the likely tests. Jest runs whole test files in workers, so Frontrun orders and selects test files: the 3 files that cover the changed line run, with all their tests.

```console
$ FRONTRUN_ONLY=likely npx jest
frontrun: running 3 of 4 test files: 3 cover changed lines.
FAIL test/discount.test.js
  Discount
    ✓ takes nothing off small orders
    ✕ takes 10% off orders of 100.00
    ✕ takes 10% off larger orders
FAIL test/receipt.test.js
  Receipt
    ✓ lists items
    ✕ totals with discount and tax
FAIL test/cart.test.js
  Cart
    ✓ adds items
    ✓ adds up prices
    ✕ discounts large orders
```

Run all the tests. The tests that just failed run first. The working tree has changes, so this run records results but no coverage.

```console
$ npx jest
frontrun: the working tree has changes, so no coverage is recorded.
FAIL test/cart.test.js
  Cart
    ✓ adds items
    ✓ adds up prices
    ✕ discounts large orders
FAIL test/receipt.test.js
  Receipt
    ✓ lists items
    ✕ totals with discount and tax
FAIL test/discount.test.js
  Discount
    ✓ takes nothing off small orders
    ✕ takes 10% off orders of 100.00
    ✕ takes 10% off larger orders
PASS test/tax.test.js
  Tax
    ✓ charges the rate
    ✓ rounds to the cent
```

## 3. Fix It

Undo the change and run all the tests. The tests that just failed still run first, and pass.

```console
$ git checkout -- src/discount.js
$ npx jest
PASS test/discount.test.js
  Discount
    ✓ takes nothing off small orders
    ✓ takes 10% off orders of 100.00
    ✓ takes 10% off larger orders
PASS test/receipt.test.js
  Receipt
    ✓ lists items
    ✓ totals with discount and tax
PASS test/cart.test.js
  Cart
    ✓ adds items
    ✓ adds up prices
    ✓ discounts large orders
PASS test/tax.test.js
  Tax
    ✓ charges the rate
    ✓ rounds to the cent
```

## 4. Change a Test

Rename a test. A changed test file runs early, even when it covers no changed line.

```sh
sed -i '' 's/"charges the rate"/"charges 8%"/' test/tax.test.js
```

```console
$ FRONTRUN_ONLY=likely npx jest
frontrun: running 1 of 4 test files: 1 is new or changed.
PASS test/tax.test.js
  Tax
    ✓ charges 8%
    ✓ rounds to the cent
```

## Reset

```sh
git checkout -- .
rm -rf node_modules/.cache/frontrun
```

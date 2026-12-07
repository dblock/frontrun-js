# Mocha Demo

A small shop with items, a cart, a discount, tax, and a receipt, tested with Mocha. `.mocharc.json` requires `frontrun/mocha`. The demo shows Frontrun running the tests most likely to fail first.

![Mocha demo](demo.gif)

The recording breaks the discount, runs only the likely tests, then all the tests, and fixes it. It is also an [MP4 video](demo.mp4).

## Setup

Run the demo from this folder, in a clean checkout. It installs Frontrun from the checkout.

```sh
npm install
```

## 1. Record a Baseline

A full passing run of a clean working tree records which lines each test runs.

```console
$ npx mocha
  Cart
    ✔ adds items
    ✔ adds up prices
    ✔ discounts large orders
  Discount
    ✔ takes nothing off small orders
    ✔ takes 10% off orders of 100.00
    ✔ takes 10% off larger orders
  Receipt
    ✔ lists items
    ✔ totals with discount and tax
  Tax
    ✔ charges the rate
    ✔ rounds to the cent
  10 passing
```

```console
$ npx frontrun status
Data: node_modules/.cache/frontrun.
Framework: mocha.
Baseline: 55fc66544de9 from 2026-12-07T13:37:42Z with Node.js 26.13.0, 10 tests.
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

Run only the likely tests. Mocha runs every test in one process, so Frontrun orders and selects single tests: only the 4 tests that cover the changed line run.

```console
$ FRONTRUN_ONLY=likely npx mocha
frontrun: running 4 of 10 tests: 4 cover changed lines.
  Discount
    1) takes 10% off orders of 100.00
    2) takes 10% off larger orders
  Receipt
    3) totals with discount and tax
  Cart
    4) discounts large orders
  0 passing
  4 failing
```

Run all the tests. The tests that just failed run first. The working tree has changes, so this run records results but no coverage.

```console
$ npx mocha
frontrun: the working tree has changes, so no coverage is recorded.
  Discount
    1) takes 10% off orders of 100.00
    2) takes 10% off larger orders
    ✔ takes nothing off small orders
  Receipt
    3) totals with discount and tax
    ✔ lists items
  Cart
    4) discounts large orders
    ✔ adds up prices
    ✔ adds items
  Tax
    ✔ charges the rate
    ✔ rounds to the cent
  6 passing
  4 failing
```

## 3. Fix It

Undo the change and run all the tests. The tests that just failed still run first, and pass.

```console
$ git checkout -- src/discount.js
$ npx mocha
  Discount
    ✔ takes 10% off orders of 100.00
    ✔ takes 10% off larger orders
    ✔ takes nothing off small orders
  Receipt
    ✔ totals with discount and tax
    ✔ lists items
  Cart
    ✔ discounts large orders
    ✔ adds items
    ✔ adds up prices
  Tax
    ✔ charges the rate
    ✔ rounds to the cent
  10 passing
```

## 4. Change a Test

Rename a test. A changed test file runs early, even when it covers no changed line.

```sh
sed -i '' 's/"charges the rate"/"charges 8%"/' test/tax.test.js
```

```console
$ FRONTRUN_ONLY=likely npx mocha
frontrun: running 2 of 10 tests: 2 are in changed test files.
  Tax
    ✔ rounds to the cent
    ✔ charges 8%
  2 passing
```

## Reset

```sh
git checkout -- .
rm -rf node_modules/.cache/frontrun
```

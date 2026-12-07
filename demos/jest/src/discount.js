// Takes 10% off orders of 100.00 or more.
const THRESHOLD = 100_00;

class Discount {
  amount(subtotal) {
    if (subtotal < THRESHOLD) return 0;

    return subtotal / 10;
  }
}

module.exports = { THRESHOLD, Discount };

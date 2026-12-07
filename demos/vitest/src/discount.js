// Takes 10% off orders of 100.00 or more.
export const THRESHOLD = 100_00;

export class Discount {
  amount(subtotal) {
    if (subtotal < THRESHOLD) return 0;

    return subtotal / 10;
  }
}

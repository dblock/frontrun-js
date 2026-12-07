import { describe, expect, test } from "vitest";
import { Discount } from "../src/discount.js";

describe("Discount", () => {
  const discount = new Discount();

  test("takes nothing off small orders", () => {
    expect(discount.amount(99_99)).toBe(0);
  });

  test("takes 10% off orders of 100.00", () => {
    expect(discount.amount(100_00)).toBe(10_00);
  });

  test("takes 10% off larger orders", () => {
    expect(discount.amount(250_00)).toBe(25_00);
  });
});

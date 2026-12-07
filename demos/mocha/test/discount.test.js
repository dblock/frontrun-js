import assert from "node:assert/strict";
import { Discount } from "../src/discount.js";

describe("Discount", () => {
  const discount = new Discount();

  it("takes nothing off small orders", () => {
    assert.equal(discount.amount(99_99), 0);
  });

  it("takes 10% off orders of 100.00", () => {
    assert.equal(discount.amount(100_00), 10_00);
  });

  it("takes 10% off larger orders", () => {
    assert.equal(discount.amount(250_00), 25_00);
  });
});

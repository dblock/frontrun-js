import assert from "node:assert/strict";
import { Tax } from "../src/tax.js";

describe("Tax", () => {
  it("charges the rate", () => {
    assert.equal(new Tax(0.08).amount(50_00), 4_00);
  });

  it("rounds to the cent", () => {
    assert.equal(new Tax(0.08).amount(9_99), 80);
  });
});

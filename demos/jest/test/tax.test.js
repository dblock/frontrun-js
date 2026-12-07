const { Tax } = require("../src/tax.js");

describe("Tax", () => {
  test("charges the rate", () => {
    expect(new Tax(0.08).amount(50_00)).toBe(4_00);
  });

  test("rounds to the cent", () => {
    expect(new Tax(0.08).amount(9_99)).toBe(80);
  });
});

import assert from "node:assert/strict";
import { Cart } from "../src/cart.js";
import { Item } from "../src/item.js";

describe("Cart", () => {
  const book = new Item("Book", 25_00);

  it("adds items", () => {
    assert.deepEqual(new Cart().add(book, 2).items, [book, book]);
  });

  it("adds up prices", () => {
    assert.equal(new Cart().add(book, 3).subtotal, 75_00);
  });

  it("discounts large orders", () => {
    assert.equal(new Cart().add(book, 4).total, 90_00);
  });
});

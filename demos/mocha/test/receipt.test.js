import assert from "node:assert/strict";
import { Cart } from "../src/cart.js";
import { Item } from "../src/item.js";
import { Receipt } from "../src/receipt.js";

describe("Receipt", () => {
  const cart = () => new Cart().add(new Item("Book", 25_00), 2).add(new Item("Lamp", 60_00));

  it("lists items", () => {
    assert.deepEqual(new Receipt(cart()).lines, ["Book x2 50.00", "Lamp x1 60.00"]);
  });

  it("totals with discount and tax", () => {
    assert.match(new Receipt(cart()).toString(), /Total 106\.92$/);
  });
});

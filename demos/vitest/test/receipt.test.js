import { describe, expect, test } from "vitest";
import { Cart } from "../src/cart.js";
import { Item } from "../src/item.js";
import { Receipt } from "../src/receipt.js";

describe("Receipt", () => {
  const cart = () => new Cart().add(new Item("Book", 25_00), 2).add(new Item("Lamp", 60_00));

  test("lists items", () => {
    expect(new Receipt(cart()).lines).toEqual(["Book x2 50.00", "Lamp x1 60.00"]);
  });

  test("totals with discount and tax", () => {
    expect(new Receipt(cart()).toString()).toMatch(/Total 106\.92$/);
  });
});

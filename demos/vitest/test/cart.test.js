import { describe, expect, test } from "vitest";
import { Cart } from "../src/cart.js";
import { Item } from "../src/item.js";

describe("Cart", () => {
  const book = new Item("Book", 25_00);

  test("adds items", () => {
    expect(new Cart().add(book, 2).items).toEqual([book, book]);
  });

  test("adds up prices", () => {
    expect(new Cart().add(book, 3).subtotal).toBe(75_00);
  });

  test("discounts large orders", () => {
    expect(new Cart().add(book, 4).total).toBe(90_00);
  });
});

const { Discount } = require("./discount.js");

// Items to buy, with a discount on large orders.
class Cart {
  constructor({ discount = new Discount() } = {}) {
    this.items = [];
    this.discount = discount;
  }

  add(item, quantity = 1) {
    for (let i = 0; i < quantity; i++) this.items.push(item);
    return this;
  }

  get subtotal() {
    return this.items.reduce((sum, item) => sum + item.price, 0);
  }

  get total() {
    return this.subtotal - this.discount.amount(this.subtotal);
  }
}

module.exports = { Cart };

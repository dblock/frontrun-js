const { Tax } = require("./tax.js");

const money = (cents) => (cents / 100).toFixed(2);

// A printed receipt for a cart, with tax.
class Receipt {
  constructor(cart, { tax = new Tax(0.08) } = {}) {
    this.cart = cart;
    this.tax = tax;
  }

  get lines() {
    const counts = new Map();
    for (const item of this.cart.items) counts.set(item, (counts.get(item) ?? 0) + 1);
    return [...counts].map(([item, count]) => `${item.name} x${count} ${money(item.price * count)}`);
  }

  get total() {
    return this.cart.total + this.tax.amount(this.cart.total);
  }

  toString() {
    return [...this.lines, `Total ${money(this.total)}`].join("\n");
  }
}

module.exports = { Receipt };

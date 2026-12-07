// Sales tax at a fixed rate, rounded to the cent.
class Tax {
  constructor(rate) {
    this.rate = rate;
  }

  amount(total) {
    return Math.round(total * this.rate);
  }
}

module.exports = { Tax };

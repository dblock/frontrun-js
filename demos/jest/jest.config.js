const frontrun = require("frontrun/jest").default;

module.exports = frontrun({
  testEnvironment: "node",
  // Run one file at a time, so the order is easy to see.
  maxWorkers: 1,
  verbose: true,
});

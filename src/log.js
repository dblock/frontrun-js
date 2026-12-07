/** An error with a message for the user, printed after `frontrun: `. */
export class FrontrunError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = "FrontrunError";
  }
}

/** @type {Set<string>} */
const warned = new Set();

/**
 * Prints a message to standard error once per process.
 * @param {string} message
 */
export function warnOnce(message) {
  if (warned.has(message)) return;
  warned.add(message);
  process.stderr.write(`frontrun: ${message}\n`);
}

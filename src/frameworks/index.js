import jest from "./jest/descriptor.js";
import mocha from "./mocha/descriptor.js";
import vitest from "./vitest/descriptor.js";

/**
 * What the core knows about a test framework.
 * @typedef {object} Descriptor
 * @property {string} title The name in messages, as in "Keeping Vitest's order."
 * @property {string[]} packages The packages whose presence in a project's `package.json` means the project uses the framework.
 * @property {string[]} testFiles The default globs of test files.
 * @property {string[]} configFiles The globs of the framework's configuration files. A change to one runs every test.
 */

/** Every supported framework. A key is the value of `framework` in the configuration, the folder in `src/frameworks/`, and the `frontrun/<name>` export. Detection searches `package.json` in this order. */
export const frameworks = { vitest, jest, mocha };

/** @typedef {keyof typeof frameworks} Framework */

import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

/** The installed package version. */
export const version = /** @type {{ version: string }} */ (require("../package.json")).version;

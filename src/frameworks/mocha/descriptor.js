import { EXTENSIONS } from "../../core/glob.js";

/** What the core knows about Mocha. It imports nothing from Mocha, so it loads without Mocha installed. */
export default {
  title: "Mocha",
  packages: ["mocha"],
  testFiles: [`**/*.{test,spec}.${EXTENSIONS}`],
  configFiles: [".mocharc*"],
};

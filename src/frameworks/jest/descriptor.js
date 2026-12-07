import { EXTENSIONS } from "../../core/glob.js";

/** What the core knows about Jest. It imports nothing from Jest, so it loads without Jest installed. */
export default {
  title: "Jest",
  packages: ["jest"],
  testFiles: [`**/__tests__/**/*.${EXTENSIONS}`, `**/*.{test,spec}.${EXTENSIONS}`],
  configFiles: ["jest.config.*"],
};

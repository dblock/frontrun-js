import { EXTENSIONS } from "../../core/glob.js";

/** What the core knows about Vitest. It imports nothing from Vitest, so it loads without Vitest installed. */
export default {
  title: "Vitest",
  packages: ["vitest"],
  testFiles: [`**/*.{test,spec}.${EXTENSIONS}`],
  configFiles: ["vite.config.*", "vitest.config.*", "vitest.workspace.*"],
};

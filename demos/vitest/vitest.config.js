import { defineConfig } from "vitest/config";
import frontrun from "frontrun/vitest";

export default defineConfig({
  plugins: [frontrun()],
  // Run one file at a time, so the order is easy to see.
  test: { fileParallelism: false, reporters: ["verbose"] },
});

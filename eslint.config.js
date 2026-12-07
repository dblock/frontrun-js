import js from "@eslint/js";
import markdown from "@eslint/markdown";
import globals from "globals";

export default [
  {
    ignores: ["coverage/**", "types/**", "tmp/**"],
  },
  {
    ...js.configs.recommended,
    files: ["**/*.js"],
    languageOptions: {
      globals: globals.node,
    },
  },
  {
    files: ["demos/jest/**/*.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { ...globals.node, ...globals.jest },
    },
  },
  {
    files: ["demos/mocha/**/*.js"],
    languageOptions: {
      globals: { ...globals.node, ...globals.mocha },
    },
  },
  {
    files: ["**/*.md"],
    plugins: { markdown },
    processor: "markdown/markdown",
  },
  {
    // Documentation examples are standalone excerpts.
    files: ["**/*.md/*.js"],
    rules: {
      "no-unused-vars": "off",
    },
  },
];

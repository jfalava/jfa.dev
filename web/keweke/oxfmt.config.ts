import { defineConfig } from "oxfmt";

import { skippedDocs, workspaceFmt } from "../../oxfmt.config.ts";

export default defineConfig({
  ...workspaceFmt,
  sortImports: {
    order: "asc",
    newlinesBetween: true,
    internalPattern: ["@/"],
    sortSideEffects: false,
    groups: [
      ["builtin"],
      ["external", "type-external"],
      ["internal", "type-internal"],
      ["parent", "type-parent"],
      ["sibling", "type-sibling"],
      ["index", "type-index"],
      ["unknown"],
    ],
  },
  sortTailwindcss: {
    stylesheet: "./src/styles/globals.css",
    attributes: ["class", "className"],
    functions: ["cn", "cva"],
    preserveDuplicates: false,
    preserveWhitespace: false,
  },
  ignorePatterns: [
    "src/routeTree.gen.ts",
    "src/translations/**",
    "translations/**",
    "node_modules/**",
    "bun.lock",
    ...skippedDocs,
  ],
});

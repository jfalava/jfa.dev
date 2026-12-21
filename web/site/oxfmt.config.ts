import { defineConfig } from "oxfmt";

import { skippedDocs, workspaceFmt } from "../../oxfmt.config.ts";

export default defineConfig({
  ...workspaceFmt,
  sortImports: {
    order: "asc",
    newlinesBetween: true,
    sortSideEffects: false,
    groups: [
      ["builtin"],
      ["external", "type-external"],
      ["parent", "type-parent"],
      ["sibling", "type-sibling"],
      ["index", "type-index"],
      ["unknown"],
    ],
  },
  sortTailwindcss: {
    stylesheet: "./src/styles.css",
    functions: ["class"],
    preserveDuplicates: false,
    preserveWhitespace: false,
  },
  ignorePatterns: ["dist/**", "node_modules/**", ...skippedDocs],
});

import { skippedDocs, workspaceFmt } from "../../oxfmt.config.ts";

import { defineConfig } from "oxfmt";

export default defineConfig({
  ...workspaceFmt,
  sortImports: {
    order: "asc",
    newlinesBetween: true,
    internalPattern: ["@/"],
    sortSideEffects: false,
    groups: ["side_effect", "builtin", "internal", "parent", "sibling", "index", "unknown"],
  },
  ignorePatterns: ["*.d.ts", "node_modules/**", ...skippedDocs],
});

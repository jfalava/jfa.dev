import { defineConfig, type OxfmtConfig } from "oxfmt";

// Options every config shares. The root formats at 80 columns and each workspace at 100.
const fmtBase: OxfmtConfig = {
  tabWidth: 2,
  useTabs: false,
  endOfLine: "lf",
  semi: true,
  singleQuote: false,
  trailingComma: "all",
  insertFinalNewline: true,
  sortPackageJson: { sortScripts: true },
};

// Workspace packages format at 100 columns; each adds its own ignores, imports and Tailwind sorting.
export const workspaceFmt: OxfmtConfig = { ...fmtBase, printWidth: 100 };

// Docs the CI `changes` filter and Workers Builds skip (see ci.yml and STANDARD.md): a push
// touching only these runs no check, so `check` must never read them. Bare names match at any
// depth, so every oxfmt config spreads this list into its `ignorePatterns`.
export const skippedDocs = [
  "README.md",
  "AGENTS.md",
  "CLAUDE.md",
  "STANDARD.md",
];

// Skipped paths that exist only at the repo root.
const skippedRootPaths = [
  "LICENSE*",
  ".agents/**",
  ".zed/**",
  ".vscode/**",
  ".github/dependabot.yml",
];

// The root config formats the repo's top-level files and any workspace without its own config.
export default defineConfig({
  ...fmtBase,
  printWidth: 80,
  ignorePatterns: ["bun.lock", ...skippedDocs, ...skippedRootPaths],
});

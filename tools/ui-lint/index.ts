// oxlint-disable no-console -- CLI: main() prints its report and baseline status to the terminal
/**
 * Source checks for the shared JFA UI rules (see the "JFA branding audit" artifact).
 *
 * Violations are counted per rule and file and compared with baseline.json: existing
 * violations are reported, only new ones fail. Silence a deliberate exception with a
 * `ui-lint-allow <rule>` comment on the same or the previous line.
 *
 * Usage: bun tools/ui-lint/index.ts [--all] [--update-baseline] [--root <dir>]
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

export type Rule =
  | "text-size"
  | "palette-color"
  | "theme-token"
  | "branding-coverage"
  | "reference-drift"
  | "alias-import"
  | "cn-import"
  | "foreign-primitive"
  | "shared-module-export"
  | "shared-module-use";

export type Violation = {
  rule: Rule;
  file: string;
  line: number;
  message: string;
};

export type SourceFile = { file: string; text: string };

export type Baseline = Partial<Record<Rule, Record<string, number>>>;

/** Branding sections and Docs previews demonstrate app UI; everything else is product code. */
const REFERENCE_PATTERNS = [
  /^web\/branding\/src\/components\/sections\//,
  /^web\/docs\/src\/components\/(keweke|opengraph)\//,
];

/** Shared modules Branding does not need to import directly, with the reason. */
const COVERAGE_EXCLUSIONS = {
  "theme-toggle": "rendered inside SiteHeader, which Branding shows live",
} satisfies Record<string, string>;

const ARBITRARY_TEXT_SIZE =
  /(?<![\w-])(?:[\w-]+:)*text-\[\d+(?:\.\d+)?(?:px|rem|em)\]/g;
const PALETTE_COLOR =
  /(?<![\w-])(?:[\w-]+:)*(?:bg|text|border|ring|fill|stroke|from|to|via|outline|decoration|divide|accent|caret|shadow)-(?:(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-(?:50|[1-9]00|950)(?:\/\d+)?(?![\w-])|\[(?:#|rgba?\(|hsla?\(|oklch\(|color-mix\()[^\]\s]*\])/g;
const CLASS_TOKEN = /^[!-]?[a-z0-9@*[][\w:!\-[\]()./%#,=&>*@~+'"]*$/;

function lineAt(text: string, index: number) {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
    }
  }
  return line;
}

function isAllowed(text: string, line: number, rule: Rule) {
  const lines = text.split("\n");
  const marker = `ui-lint-allow ${rule}`;
  return Boolean(
    lines[line - 1]?.includes(marker) || lines[line - 2]?.includes(marker),
  );
}

export function isReference(file: string) {
  return REFERENCE_PATTERNS.some((pattern) => pattern.test(file));
}

/** color-mix of theme tokens only, such as an opaque tint for a sticky bar, follows the theme. */
function isTokenMix(token: string) {
  const mix = token.indexOf("[color-mix(");
  return mix !== -1 && !/#|rgba?\(|hsla?\(|oklch\(/.test(token.slice(mix + 11));
}

/** Arbitrary font sizes and raw palette colors bypass the shared type roles and tokens. */
export function checkClassTokens({ file, text }: SourceFile) {
  const violations: Array<Violation> = [];
  const scan = (
    pattern: RegExp,
    rule: Rule,
    message: (match: string) => string,
  ) => {
    for (const match of text.matchAll(pattern)) {
      if (isTokenMix(match[0])) {
        continue;
      }
      const line = lineAt(text, match.index);
      if (!isAllowed(text, line, rule)) {
        violations.push({ rule, file, line, message: message(match[0]) });
      }
    }
  };
  scan(
    ARBITRARY_TEXT_SIZE,
    "text-size",
    (token) =>
      `${token}: use a type role (type-ui, type-compact, type-meta…), text-xs and up, or text-kbd for keyboard notation`,
  );
  scan(
    PALETTE_COLOR,
    "palette-color",
    (token) =>
      `${token}: use a theme token (primary, success, destructive, muted…)`,
  );
  return violations;
}

/** Custom properties declared by the brand (@jfalava/ui-brand tailwind.css and tokens.css). */
export function declaredTokens(css: string) {
  return new Set(
    [...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].flatMap((match) => match[1] ?? []),
  );
}

/** Apps inherit the shared theme; they may add scoped variables and fonts, not replace globals. */
export function checkThemeTokens(
  { file, text }: SourceFile,
  sharedTokens: Set<string>,
) {
  const violations: Array<Violation> = [];
  const css = text.replaceAll(/\/\*[\s\S]*?\*\//g, (comment) =>
    comment.replaceAll(/[^\n]/g, " "),
  );
  for (const match of css.matchAll(/(--[a-z0-9-]+)\s*:/g)) {
    const [, token = ""] = match;
    const line = lineAt(css, match.index);
    if (sharedTokens.has(token) && !isAllowed(text, line, "theme-token")) {
      violations.push({
        rule: "theme-token",
        file,
        line,
        message: `${token} redefines a shared token from @jfalava/ui-brand`,
      });
    }
  }
  for (const block of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const [, selectorText = "", body = ""] = block;
    const selectors = selectorText.trim().split(/\s*,\s*/);
    if (
      !selectors.some((selector) => /^(html|body|:root|\*)$/.test(selector))
    ) {
      continue;
    }
    const declaration = /font-family\s*:([^;]*)/.exec(body);
    if (!declaration || (declaration[1] ?? "").includes("var(")) {
      continue;
    }
    const line = lineAt(
      css,
      block.index + selectorText.length + 1 + declaration.index,
    );
    if (!isAllowed(text, line, "theme-token")) {
      violations.push({
        rule: "theme-token",
        file,
        line,
        message: `${selectorText.trim()} sets a literal font-family; use the shared font tokens or a scoped class`,
      });
    }
  }
  return violations;
}

/** Static strings that look like Tailwind class lists, such as className values and cn/cva args. */
export function classStrings(text: string) {
  const strings: Array<{ tokens: Array<string>; line: number }> = [];
  for (const match of text.matchAll(/"([^"\n\\]*)"|`([^`$\\]*)`/g)) {
    const tokens = (match[1] ?? match[2] ?? "").trim().split(/\s+/);
    if (
      tokens.length >= 5 &&
      tokens.every((token) => CLASS_TOKEN.test(token)) &&
      tokens.some((token) => token.includes("-"))
    ) {
      strings.push({ tokens, line: lineAt(text, match.index) });
    }
  }
  return strings;
}

/**
 * A reference example whose class list nearly matches product code is a hand copy. When the
 * copy is not exact, the reference shows something production no longer does.
 */
export function checkReferenceDrift(
  references: Array<SourceFile>,
  products: Array<SourceFile>,
) {
  const productStrings = products.flatMap(({ file, text }) =>
    classStrings(text).map(({ tokens, line }) => ({
      set: new Set(tokens),
      file,
      line,
    })),
  );
  const violations: Array<Violation> = [];
  for (const { file, text } of references) {
    for (const { tokens, line } of classStrings(text)) {
      if (isAllowed(text, line, "reference-drift")) {
        continue;
      }
      const set = new Set(tokens);
      let best:
        | { score: number; match: (typeof productStrings)[number] }
        | undefined;
      let exact = false;
      for (const candidate of productStrings) {
        let shared = 0;
        for (const token of set) {
          if (candidate.set.has(token)) {
            shared++;
          }
        }
        if (shared === set.size && shared === candidate.set.size) {
          exact = true;
          break;
        }
        // Dice similarity: one pair of swapped values in a long list still matches.
        const score = (2 * shared) / (set.size + candidate.set.size);
        if (!best || score > best.score) {
          best = { score, match: candidate };
        }
      }
      if (exact || !best || best.score < 0.75) {
        continue;
      }
      const missing = [...best.match.set].filter((token) => !set.has(token));
      const extra = [...set].filter((token) => !best.match.set.has(token));
      violations.push({
        rule: "reference-drift",
        file,
        line,
        message: `differs from ${best.match.file}:${best.match.line}${missing.length ? `; missing ${missing.join(" ")}` : ""}${extra.length ? `; only here ${extra.join(" ")}` : ""}. Reuse the product component or a shared recipe`,
      });
    }
  }
  return violations;
}

/** Modules re-exported by common/src/components/ui/index.ts, with their export names. */
export function sharedModules(indexSource: string) {
  return [
    ...indexSource.matchAll(/export\s*\{([^}]*)\}\s*from\s*"\.\/([\w-]+)"/g),
  ].map(([, names = "", module = ""]) => ({
    module,
    exports: names
      .split(",")
      .map((name) => name.replace(/^\s*type\s+/, "").trim())
      .filter(Boolean),
  }));
}

/** Names imported from @jfa.dev/common/ui across the given files. */
function sharedUiImports(files: Array<SourceFile>) {
  return new Set(
    files.flatMap(({ text }) =>
      [
        ...text.matchAll(
          /import\s*\{([^}]*)\}\s*from\s*"@jfa\.dev\/common\/ui"/g,
        ),
      ].flatMap((match) =>
        (match[1] ?? "")
          .split(",")
          .map((name) => name.replace(/^\s*type\s+/, "").trim()),
      ),
    ),
  );
}

/** Every shared UI module needs an executable Branding example or a listed exclusion. */
export function checkBrandingCoverage(
  indexSource: string,
  branding: Array<SourceFile>,
) {
  const imported = sharedUiImports(branding);
  const violations: Array<Violation> = [];
  for (const { module, exports } of sharedModules(indexSource)) {
    if (module in COVERAGE_EXCLUSIONS) {
      continue;
    }
    if (!exports.some((name) => imported.has(name))) {
      violations.push({
        rule: "branding-coverage",
        file: `common/src/components/ui/${module}.tsx`,
        line: 1,
        message: `no Branding section imports ${exports.join(", ")}; add an example or a COVERAGE_EXCLUSIONS entry`,
      });
    }
  }
  return violations;
}

/**
 * Shared components exist because something needs them: every file in components/ui is
 * exported, and every exported module is used by product code or another shared module.
 * Branding and Docs examples do not count as use.
 */
export function checkSharedModules(
  indexSource: string,
  uiModules: Array<SourceFile>,
  products: Array<SourceFile>,
) {
  const modules = sharedModules(indexSource);
  const exported = new Set(modules.map(({ module }) => module));
  const imported = sharedUiImports(products);
  const violations: Array<Violation> = [];
  for (const { file } of uiModules) {
    const module = path.basename(file, ".tsx");
    if (!exported.has(module)) {
      violations.push({
        rule: "shared-module-export",
        file,
        line: 1,
        message: `${module} is not exported from common/src/components/ui/index.ts`,
      });
    }
  }
  for (const { module, exports } of modules) {
    const usedInternally = uiModules.some(
      ({ file, text }) =>
        path.basename(file, ".tsx") !== module &&
        text.includes(`from "./${module}"`),
    );
    if (usedInternally || exports.some((name) => imported.has(name))) {
      continue;
    }
    const source = uiModules.find(
      ({ file }) => path.basename(file, ".tsx") === module,
    );
    if (source?.text.includes("ui-lint-allow shared-module-use")) {
      continue;
    }
    violations.push({
      rule: "shared-module-use",
      file: `common/src/components/ui/${module}.tsx`,
      line: 1,
      message: `no app uses ${module}; add shared components only when a product needs them`,
    });
  }
  return violations;
}

const FOREIGN_PRIMITIVE = /^(?:@radix-ui\/.+|@base-ui\/.+|vaul)$/;

/** Shared behavior comes from React Aria Components; other primitive libraries are not allowed. */
export function checkForeignPrimitives(
  sources: Array<SourceFile>,
  manifests: Array<SourceFile>,
) {
  const violations: Array<Violation> = [];
  for (const { file, text } of sources) {
    for (const match of text.matchAll(/(?:from|import)\s*\(?\s*"([^"]+)"/g)) {
      const [, specifier = ""] = match;
      if (!FOREIGN_PRIMITIVE.test(specifier)) {
        continue;
      }
      const line = lineAt(text, match.index);
      if (isAllowed(text, line, "foreign-primitive")) {
        continue;
      }
      violations.push({
        rule: "foreign-primitive",
        file,
        line,
        message: `${specifier}: use react-aria-components through @jfa.dev/common/ui`,
      });
    }
  }
  for (const { file, text } of manifests) {
    for (const match of text.matchAll(/^\s*"([^"]+)"\s*:/gm)) {
      const [, dependency = ""] = match;
      if (!FOREIGN_PRIMITIVE.test(dependency)) {
        continue;
      }
      violations.push({
        rule: "foreign-primitive",
        file,
        line: lineAt(text, match.index),
        message: `${dependency} dependency: use react-aria-components through @jfa.dev/common/ui`,
      });
    }
  }
  return violations;
}

/**
 * common/src/lib/utils.ts configures cn with the custom font sizes; the bare package treats
 * text-kbd and text-label as colors and drops them. shadcn CLI output imports the bare package.
 */
export function checkCnImports(sources: Array<SourceFile>) {
  const violations: Array<Violation> = [];
  for (const { file, text } of sources) {
    if (file === "common/src/lib/utils.ts") {
      continue;
    }
    for (const match of text.matchAll(/from\s*"cn(?:\/[^"]*)?"/g)) {
      const line = lineAt(text, match.index);
      if (isAllowed(text, line, "cn-import")) {
        continue;
      }
      violations.push({
        rule: "cn-import",
        file,
        line,
        message: `import cn from @jfa.dev/common (or ../../lib/utils inside Common), not the bare cn package`,
      });
    }
  }
  return violations;
}

/** Apps alias @/ to their own src, so an @/ import inside Common resolves into the importing app. */
export function checkAliasImports(common: Array<SourceFile>) {
  const violations: Array<Violation> = [];
  for (const { file, text } of common) {
    for (const match of text.matchAll(
      /(?:from|import)\s*\(?\s*"(@\/[^"]*)"/g,
    )) {
      const line = lineAt(text, match.index);
      if (isAllowed(text, line, "alias-import")) {
        continue;
      }
      violations.push({
        rule: "alias-import",
        file,
        line,
        message: `${match[1]}: use a relative import inside common/src (shadcn CLI output uses @/)`,
      });
    }
  }
  return violations;
}

/** Rule names of a baseline-shaped record, in insertion order. */
function ruleKeys(counts: Baseline) {
  // SAFETY: Baseline keys are Rule names: countViolations writes them, and baseline.json is
  // written by --update-baseline from countViolations. Unknown names pass through unchanged.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Object.keys widens Baseline's Rule keys to string
  return Object.keys(counts) as Array<Rule>;
}

export function countViolations(violations: Array<Violation>) {
  const counts: Baseline = {};
  for (const { rule, file } of violations) {
    const files = (counts[rule] ??= {});
    files[file] = (files[file] ?? 0) + 1;
  }
  return counts;
}

/** Rule and file pairs whose count grew past the baseline, and pairs that can shrink. */
export function compareWithBaseline(
  violations: Array<Violation>,
  baseline: Baseline,
) {
  const counts = countViolations(violations);
  const grown: Array<{
    rule: Rule;
    file: string;
    count: number;
    allowed: number;
  }> = [];
  const shrunk: Array<{
    rule: Rule;
    file: string;
    count: number;
    allowed: number;
  }> = [];
  const rules = new Set([...ruleKeys(counts), ...ruleKeys(baseline)]);
  for (const rule of rules) {
    const files = new Set([
      ...Object.keys(counts[rule] ?? {}),
      ...Object.keys(baseline[rule] ?? {}),
    ]);
    for (const file of files) {
      const count = counts[rule]?.[file] ?? 0;
      const allowed = baseline[rule]?.[file] ?? 0;
      if (count > allowed) {
        grown.push({ rule, file, count, allowed });
      }
      if (count < allowed) {
        shrunk.push({ rule, file, count, allowed });
      }
    }
  }
  return { grown, shrunk };
}

function sortedBaseline(counts: Baseline) {
  const sorted: Baseline = {};
  for (const rule of ruleKeys(counts).sort()) {
    const files = counts[rule] ?? {};
    sorted[rule] = Object.fromEntries(
      Object.keys(files)
        .sort()
        .map((file) => [file, files[file] ?? 0]),
    );
  }
  return sorted;
}

export function lintRepository(root: string) {
  const listed = execFileSync(
    "git",
    [
      "ls-files",
      "--cached",
      "--others",
      "--exclude-standard",
      "--",
      ":(glob)web/*/src/**",
      ":(glob)web/*/package.json",
      "common/src",
      "common/package.json",
    ],
    { cwd: root, encoding: "utf8" },
  )
    .split("\n")
    .filter(Boolean);
  const read = (file: string): SourceFile => ({
    file,
    text: readFileSync(path.join(root, file), "utf8"),
  });
  const scripts = listed
    .filter((file) => /\.tsx?$/.test(file))
    .filter(
      (file) => !/\.(test|spec)\.tsx?$|routeTree\.gen\.ts$|\.d\.ts$/.test(file),
    )
    .map(read);
  const appStyles = listed
    .filter((file) => file.startsWith("web/") && file.endsWith(".css"))
    .map(read);
  const brand = createRequire(path.join(root, "common/package.json"));
  const sharedTokens = declaredTokens(
    ["tailwind.css", "tokens.css"]
      .map((name) =>
        readFileSync(brand.resolve(`@jfalava/ui-brand/${name}`), "utf8"),
      )
      .join("\n"),
  );
  const indexSource = read("common/src/components/ui/index.ts").text;
  const uiModules = scripts.filter(({ file }) =>
    /^common\/src\/components\/ui\/[\w-]+\.tsx$/.test(file),
  );
  const products = scripts.filter(
    ({ file }) =>
      file.startsWith("web/") &&
      !file.startsWith("web/branding/") &&
      !isReference(file),
  );

  return [
    ...scripts.flatMap(checkClassTokens),
    ...appStyles.flatMap((file) => checkThemeTokens(file, sharedTokens)),
    ...checkAliasImports(
      scripts.filter(({ file }) => file.startsWith("common/src/")),
    ),
    ...checkCnImports(scripts),
    ...checkForeignPrimitives(
      scripts,
      listed.filter((file) => file.endsWith("package.json")).map(read),
    ),
    ...checkSharedModules(indexSource, uiModules, products),
    ...checkBrandingCoverage(
      indexSource,
      scripts.filter(({ file }) => file.startsWith("web/branding/src/")),
    ),
    ...checkReferenceDrift(
      scripts.filter(({ file }) => isReference(file)),
      scripts.filter(({ file }) => !isReference(file)),
    ),
  ];
}

function main(argv: Array<string>) {
  const rootIndex = argv.indexOf("--root");
  const rootArg = rootIndex === -1 ? undefined : argv[rootIndex + 1];
  if (rootIndex !== -1 && rootArg === undefined) {
    throw new TypeError("--root needs a directory argument");
  }
  const root = rootArg === undefined ? process.cwd() : path.resolve(rootArg);
  const baselinePath = path.join(import.meta.dirname, "baseline.json");
  const violations = lintRepository(root);
  const format = (v: Violation) =>
    `${v.file}:${v.line}  ${v.rule}  ${v.message}`;

  if (argv.includes("--update-baseline")) {
    writeFileSync(
      baselinePath,
      `${JSON.stringify(sortedBaseline(countViolations(violations)), null, 2)}\n`,
    );
    console.warn(
      `ui-lint: baseline records ${violations.length} existing violations`,
    );
    return 0;
  }

  // oxlint-disable-next-line typescript/no-unsafe-assignment -- baseline.json is written by --update-baseline in the Baseline shape
  const baseline: Baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
  if (argv.includes("--all")) {
    for (const violation of violations) {
      console.warn(format(violation));
    }
  }
  const { grown, shrunk } = compareWithBaseline(violations, baseline);
  for (const { rule, file, count, allowed } of grown) {
    console.error(
      `\n${file}: ${count - allowed} new ${rule} (baseline ${allowed})`,
    );
    for (const violation of violations) {
      if (violation.rule === rule && violation.file === file) {
        console.error(`  ${format(violation)}`);
      }
    }
  }
  const byRule = countViolations(violations);
  const summary = Object.entries(byRule)
    .map(
      ([rule, files]) =>
        `${rule} ${Object.values(files).reduce((a, b) => a + b, 0)}`,
    )
    .join(", ");
  console.warn(
    `\nui-lint: ${violations.length} violations (${summary || "none"})`,
  );
  if (shrunk.length) {
    console.warn(
      `ui-lint: ${shrunk.length} baseline entries can shrink; run bun tools/ui-lint/index.ts --update-baseline`,
    );
  }
  if (grown.length) {
    console.error(
      "ui-lint: new violations. Fix them, or mark a deliberate exception with `ui-lint-allow <rule>`.",
    );
    return 1;
  }
  return 0;
}

if (import.meta.main) {
  process.exit(main(process.argv.slice(2)));
}

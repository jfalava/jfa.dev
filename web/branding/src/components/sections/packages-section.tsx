import { Specimen } from "@/components/preview";
import { Section } from "@/components/section";

const PACKAGES = [
  {
    name: "@jfalava/ui-brand",
    use: "Any stack. Tokens, fonts, element defaults, type roles and layout classes in plain CSS, with no dependencies; this page's whole theme.",
    snippets: [
      `@import "@jfalava/ui-brand"; /* plain CSS */`,
      `@import "tailwindcss";\n@import "@jfalava/ui-brand/tailwind.css"; /* Tailwind v4 theme */`,
      `import tokens from "@jfalava/ui-brand/tokens.json" with { type: "json" };`,
    ],
  },
  {
    name: "@jfalava/ui-og",
    use: "Share cards for any site, drawn on Node or Bun. The Vite plugin draws them during vite build.",
    snippets: [
      `import { shareCards } from "@jfalava/ui-og/vite";\n\nshareCards({ site: { url: "https://jfa.dev", name: "DOCS" }, pages: () => pages });`,
      `import { cardFile } from "@jfalava/ui-og/paths"; // og/<path>.png, for og:image`,
    ],
  },
  {
    name: "@jfalava/ui-astro",
    use: "Astro docs sites on Cloudflare's Nimbus: its components and theme in the brand. Astro components do not render in this React app; the docs sites show them.",
    snippets: [
      `import "@jfalava/ui-astro/theme.css";\nimport { SearchDialog } from "@jfalava/ui-astro/ui/search";`,
    ],
  },
  {
    name: "@jfalava/ui-effect-cli",
    use: "Effect CLIs: status lines, tables, progress, prompts, help and program status, one subpath each.",
    snippets: [`import { makeUi } from "@jfalava/ui-effect-cli/style";`],
  },
  {
    name: "jfalava-ui-clap",
    use: "Rust CLIs on clap, from crates.io: ui-effect-cli's glyph sets and status lines, OSC 7501 program status, a live row and help styles. A test keeps its glyphs ui-effect-cli's.",
    snippets: [
      `cargo add jfalava-ui-clap`,
      `#[derive(clap::Parser)]\n#[command(styles = jfalava_ui_clap::HELP)]\nstruct Cli {}`,
    ],
  },
];

export function PackagesSection() {
  return (
    <Section
      description="The brand ships from jfalava/ui as one package per stack, on npm and crates.io, each versioned on its own. jfa.dev's shared components (@jfa.dev/common/ui) stay in this repository."
      id="packages"
      title="Packages"
    >
      {PACKAGES.map((pkg) => (
        <Specimen key={pkg.name}>
          <div className="reading-measure space-y-1">
            <p className="font-mono text-sm font-semibold">{pkg.name}</p>
            <p className="type-ui text-muted-foreground">{pkg.use}</p>
          </div>
          {pkg.snippets.map((snippet) => (
            <pre
              className="max-w-full overflow-x-auto rounded-lg border border-border bg-muted p-3 font-mono text-xs leading-relaxed"
              key={snippet}
            >
              {snippet}
            </pre>
          ))}
        </Specimen>
      ))}
    </Section>
  );
}

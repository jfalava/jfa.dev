import { ArrowUpRight } from "lucide-react";

import { Specimen } from "@/components/preview";
import { Section } from "@/components/section";

const PACKAGES = [
  {
    name: "@jfalava/ui-brand",
    href: "https://www.npmjs.com/package/@jfalava/ui-brand",
    use: "Any stack. Tokens, fonts, element defaults, type roles and layout classes in plain CSS, with no dependencies; this page's whole theme.",
  },
  {
    name: "@jfalava/ui-og",
    href: "https://www.npmjs.com/package/@jfalava/ui-og",
    use: "Share cards for any site, drawn on Node or Bun. The Vite plugin draws them during vite build.",
  },
  {
    name: "@jfalava/ui-astro",
    href: "https://www.npmjs.com/package/@jfalava/ui-astro",
    use: "Astro docs sites on Cloudflare's Nimbus: its components and theme in the brand. Astro components do not render in this React app; the docs sites show them.",
  },
  {
    name: "@jfalava/ui-effect-cli",
    href: "https://www.npmjs.com/package/@jfalava/ui-effect-cli",
    use: "Effect CLIs: status lines, tables, progress, prompts, help and program status, one subpath each.",
  },
  {
    name: "jfalava-ui-clap",
    href: "https://crates.io/crates/jfalava-ui-clap",
    use: "Rust CLIs on clap, from crates.io: ui-effect-cli's glyph sets and status lines, OSC 7501 program status, a live row and help styles. A test keeps its lines ui-effect-cli's.",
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
            <a
              className="inline-flex items-center gap-1 font-mono text-sm font-semibold"
              href={pkg.href}
              rel="noopener noreferrer"
              target="_blank"
            >
              {pkg.name}
              <ArrowUpRight aria-hidden className="size-4" />
            </a>
            <p className="type-ui text-muted-foreground">{pkg.use}</p>
          </div>
        </Specimen>
      ))}
    </Section>
  );
}

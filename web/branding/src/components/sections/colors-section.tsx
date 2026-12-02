import tokens from "@jfalava/ui-brand/tokens.json" with { type: "json" };

import { Specimen } from "@/components/preview";
import { Section } from "@/components/section";

/** Dark surfaces that stay dark in both themes, for artwork and editor chrome. */
const FIXED_SURFACES: Array<{ bg: string; name: string; use: string }> = [
  { bg: "bg-stage", name: "stage", use: "Landing hero" },
  { bg: "bg-rail", name: "rail", use: "OpenGraph tool rail" },
  { bg: "bg-rail-border", name: "rail-border", use: "Rail edge" },
  { bg: "bg-rail-swatch", name: "rail-swatch", use: "Rail swatch hint" },
  { bg: "bg-rail-foreground", name: "rail-foreground", use: "Rail icons and captions" },
];

const FIXED = new Set(FIXED_SURFACES.map((surface) => surface.name));
const DARK = new Map(Object.entries(tokens.color.dark));

/** Every colour token in the brand, in tokens.json order, with its light and dark hex. */
const TOKENS = Object.entries(tokens.color.light)
  .filter(([name]) => !FIXED.has(name))
  .map(([name, light]) => ({
    name,
    light: light.hex,
    dark: DARK.get(name)?.hex ?? light.hex,
  }));

export function ColorsSection() {
  return (
    <Section
      description="The --jfa-* tokens from @jfalava/ui-brand, which tailwind.css names bg-primary, text-muted-foreground and so on; tokens.json carries the same values with hex for manifests, cards and terminals. Toggle the header theme to see light and dark; fixed surfaces stay dark in both."
      id="colors"
      title="Colors"
    >
      <Specimen label="Tokens">
        <ul className="grid w-full grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          {TOKENS.map((token) => (
            <li className="flex items-center gap-3" key={token.name}>
              <span
                aria-hidden="true"
                className="size-8 shrink-0 rounded-md border border-border"
                style={{ background: `var(--jfa-${token.name})` }}
              />
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-mono text-xs">{token.name}</span>
                <span className="type-meta font-mono">
                  {token.light} · {token.dark}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Specimen>
      <Specimen label="Pairings">
        <div className="flex flex-wrap gap-2">
          <span className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground">
            primary
          </span>
          <span className="rounded-md bg-secondary px-3 py-1.5 text-sm text-secondary-foreground">
            secondary
          </span>
          <span className="rounded-md bg-muted px-3 py-1.5 text-sm text-muted-foreground">
            muted
          </span>
          <span className="rounded-md bg-accent px-3 py-1.5 text-sm text-accent-foreground">
            accent
          </span>
          <span className="rounded-md bg-destructive px-3 py-1.5 text-sm text-destructive-foreground">
            destructive
          </span>
          <span className="rounded-md bg-success px-3 py-1.5 text-sm text-success-foreground">
            success
          </span>
          <span className="rounded-md border border-warning/40 bg-warning/10 px-3 py-1.5 text-sm text-warning">
            warning
          </span>
        </div>
      </Specimen>
      <Specimen label="Fixed surfaces">
        <div className="flex w-full flex-col gap-3">
          <ul className="grid w-full grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-5">
            {FIXED_SURFACES.map((token) => (
              <li className="flex items-center gap-3" key={token.name}>
                <span
                  aria-hidden="true"
                  className={`size-8 shrink-0 rounded-md border border-border ${token.bg}`}
                />
                <span className="flex min-w-0 flex-col">
                  <span className="font-mono text-xs">{token.name}</span>
                  <span className="type-meta">{token.use}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-md bg-stage px-3 py-1.5 text-sm text-white">
              white on stage
            </span>
            <span className="rounded-md border border-rail-border bg-rail px-3 py-1.5 text-sm text-rail-foreground">
              rail-foreground on rail
            </span>
          </div>
        </div>
      </Specimen>
    </Section>
  );
}

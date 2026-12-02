import { glyphs, specimens } from "virtual:terminal-specimens";

import { Specimen } from "@/components/preview";
import { Section } from "@/components/section";

/** picocolors' SGR attributes as brand tokens, so terminal colours follow the page theme. */
const STYLE_CLASSES = {
  bold: "font-semibold",
  dim: "text-muted-foreground",
  red: "text-destructive",
  green: "text-success",
  yellow: "text-warning",
  blue: "text-primary",
  cyan: "text-chart-3",
} as const;

export function TerminalSection() {
  return (
    <Section
      description="@jfalava/ui-effect-cli, the terminal UI of the Effect CLIs (manifold, machine-memory, outfitting-manager); clanka draws the same lines in Rust through jfalava-ui-clap. Every block is the package's own output, drawn when the page builds, with its unicode glyphs and ANSI colours mapped onto the brand tokens."
      id="terminal"
      title="Terminal"
    >
      {specimens.map((specimen) => (
        <Specimen key={specimen.label} label={specimen.label}>
          <pre className="max-w-full overflow-x-auto rounded-lg border border-border bg-card p-4 font-mono text-xs leading-relaxed text-card-foreground">
            {specimen.lines.map((line, index) => (
              // Lines are fixed output; their order never changes.
              <div key={index}>
                {line.length === 0
                  ? "\u00a0"
                  : line.map((run, runIndex) => (
                      <span
                        className={run.styles.map((style) => STYLE_CLASSES[style]).join(" ")}
                        key={runIndex}
                      >
                        {run.text}
                      </span>
                    ))}
              </div>
            ))}
          </pre>
          <p className="type-meta font-mono">{specimen.code}</p>
        </Specimen>
      ))}
      <Specimen label="Glyph sets">
        <table className="type-ui">
          <thead>
            <tr className="text-left">
              <th className="type-label pr-8 pb-2 text-muted-foreground">Glyph</th>
              <th className="type-label pr-8 pb-2 text-muted-foreground">unicode</th>
              <th className="type-label pb-2 text-muted-foreground">ascii</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {glyphs.map((glyph) => (
              <tr key={glyph.name}>
                <td className="pr-8 text-muted-foreground">{glyph.name}</td>
                <td className="pr-8">{glyph.unicode}</td>
                <td>{glyph.ascii}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="type-meta reading-measure">
          The default nerd set swaps the status and checkbox glyphs for Nerd Font icons, which need
          a Nerd Font; ascii is for output that agents read.
        </p>
      </Specimen>
    </Section>
  );
}

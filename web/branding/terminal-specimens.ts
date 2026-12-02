/**
 * Terminal specimens for the Branding page, drawn by @jfalava/ui-effect-cli itself. The
 * `virtual:terminal-specimens` module runs it in Node when Vite loads the page (dev and build)
 * and exports its output as styled runs, so the browser bundle never includes the CLI package
 * and the page shows what the CLIs print, not a hand-written copy of it.
 */
import { barLine } from "@jfalava/ui-effect-cli/progress";
import { glyphSets, makeUi } from "@jfalava/ui-effect-cli/style";
import type { Glyphs } from "@jfalava/ui-effect-cli/style";
import { renderKeyValues, renderTable } from "@jfalava/ui-effect-cli/table";
import type { Plugin } from "vite";

/** The SGR attributes picocolors writes. */
export type AnsiStyle = "bold" | "dim" | "red" | "green" | "yellow" | "blue" | "cyan";

export interface AnsiRun {
  readonly text: string;
  readonly styles: ReadonlyArray<AnsiStyle>;
}

export interface TerminalSpecimen {
  readonly label: string;
  readonly code: string;
  readonly lines: ReadonlyArray<ReadonlyArray<AnsiRun>>;
}

export interface GlyphRow {
  readonly name: string;
  readonly unicode: string;
  readonly ascii: string;
}

const FOREGROUND = new Map<number, AnsiStyle>([
  [31, "red"],
  [32, "green"],
  [33, "yellow"],
  [34, "blue"],
  [36, "cyan"],
]);

/** Splits one line of SGR-styled text into runs; other escape sequences are not expected. */
export function parseAnsi(line: string): Array<AnsiRun> {
  const runs: Array<AnsiRun> = [];
  let bold = false;
  let dim = false;
  let foreground: AnsiStyle | undefined;
  let start = 0;
  const push = (text: string) => {
    if (text === "") {
      return;
    }
    const styles: Array<AnsiStyle> = [];
    if (bold) {
      styles.push("bold");
    }
    if (dim) {
      styles.push("dim");
    }
    if (foreground) {
      styles.push(foreground);
    }
    runs.push({ text, styles });
  };
  // oxlint-disable-next-line no-control-regex -- SGR sequences start with ESC, which is the match.
  for (const match of line.matchAll(/\u001b\[([\d;]*)m/gu)) {
    push(line.slice(start, match.index));
    start = match.index + match[0].length;
    for (const code of (match[1] || "0").split(";").map(Number)) {
      switch (code) {
        case 0:
          [bold, dim, foreground] = [false, false, undefined];
          break;
        case 1:
          bold = true;
          break;
        case 2:
          dim = true;
          break;
        case 22:
          [bold, dim] = [false, false];
          break;
        case 39:
          foreground = undefined;
          break;
        default:
          foreground = FOREGROUND.get(code) ?? foreground;
      }
    }
  }
  push(line.slice(start));
  return runs;
}

function specimen(label: string, code: string, text: string | Array<string>): TerminalSpecimen {
  const lines = (Array.isArray(text) ? text : text.split("\n")).map(parseAnsi);
  return { label, code, lines };
}

/** Unicode glyphs with colour: Google Sans Code has no Nerd Font icons. */
export function terminalSpecimens(): Array<TerminalSpecimen> {
  const ui = makeUi({ glyphs: "unicode", color: true });
  return [
    specimen("Status lines", "ui.success · ui.info · ui.note · ui.warning · ui.error", [
      ui.success("Synced 42 memories"),
      ui.info("Using the remote database"),
      ui.note("3 records expire this week"),
      ui.warning("Two records share a topic\nRun the checkpoint to merge them"),
      ui.error("The remote token expired"),
    ]),
    specimen("A failure and its next step", "ui.failed · ui.hint", [
      ui.failed("remote setup failed"),
      ui.hint(`Run ${ui.key("machine-memory init --remote")} again`),
    ]),
    specimen(
      "Inline vocabulary",
      "ui.heading · ui.key · ui.hash · ui.muted",
      `  ${ui.heading("Repository")}  ${ui.key("jfalava/ui")} at ${ui.hash("9070d95")} ${ui.muted("2 minutes ago")}`,
    ),
    specimen(
      "Table",
      "renderTable(headers, rows, { widths })",
      renderTable(
        ["Package", "Stack", "Holds"],
        [
          ["ui-brand", "Any", "Tokens, fonts, element defaults, type roles"],
          ["ui-astro", "Astro", "Nimbus docs components and theme"],
          ["ui-og", "Node, Vite", "Share cards drawn at build time"],
          ["ui-effect-cli", "Effect CLIs", "This output"],
        ],
        { ui, widths: [14, 11, 30] },
      ),
    ),
    specimen(
      "Key values",
      "renderKeyValues(values)",
      renderKeyValues({ repository: "jfalava/ui", packages: 4, released: "2026-12-02" }, ui),
    ),
    specimen(
      "Progress",
      "barLine({ done, total, counts, startedAt, now })",
      `  ${barLine({ done: 34, total: 104, counts: [["matched", 3]], startedAt: 0, now: 4000 }, ui)}`,
    ),
  ];
}

const GLYPH_NAMES = [
  "success",
  "failure",
  "info",
  "note",
  "warning",
  "error",
  "activity",
  "item",
  "detail",
  "bullet",
  "pointer",
  "checkboxOn",
  "checkboxOff",
] as const satisfies ReadonlyArray<keyof Glyphs>;

export function glyphRows(): Array<GlyphRow> {
  return GLYPH_NAMES.map((name) => ({
    name,
    unicode: glyphSets.unicode[name],
    ascii: glyphSets.ascii[name],
  }));
}

const ID = "virtual:terminal-specimens";

export function terminalSpecimensModule(): Plugin {
  return {
    name: "jfa:terminal-specimens",
    resolveId: (id) => (id === ID ? `\0${ID}` : undefined),
    load(id) {
      if (id !== `\0${ID}`) {
        return;
      }
      return [
        `export const specimens = ${JSON.stringify(terminalSpecimens())};`,
        `export const glyphs = ${JSON.stringify(glyphRows())};`,
      ].join("\n");
    },
  };
}

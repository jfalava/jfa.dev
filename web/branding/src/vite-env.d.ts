interface ImportMetaEnv {
  readonly VITE_BASE_PATH?: string;
}

declare module "virtual:terminal-specimens" {
  export const specimens: Array<import("../terminal-specimens").TerminalSpecimen>;
  export const glyphs: Array<import("../terminal-specimens").GlyphRow>;
}

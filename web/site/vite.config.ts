import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { pwaManifest } from "@jfa.dev/common/vite/pwa-manifest";
import { sharedFonts } from "@jfa.dev/common/vite/shared-fonts";
import { themeModeScript } from "@jfalava/ui-effect-ui/preferences";
import { shareCards } from "@jfalava/ui-og/vite";
import tailwindcss from "@tailwindcss/vite";
import type { Plugin } from "vite";
import { defineConfig } from "vite-plus";

import { atlasMarks } from "./src/atlas.ts";
import { installedScript } from "./src/keweke/installed.ts";
import { ORIGIN, cards, indexedHrefs } from "./src/share.ts";

// The Worker and browser use the same versioned URLs, including for SVG downloads.
const atlasAssets = (): Plugin => {
  const require = createRequire(import.meta.url);
  const files = new Map<string, Buffer>();
  for (const { path, day, night } of atlasMarks) {
    files.set(night, readFileSync(require.resolve(`@jfalava/ui-brand/${path}`)));
    files.set(day, readFileSync(require.resolve(`@jfalava/ui-brand/day/${path}`)));
  }
  return {
    name: "site:atlas",
    applyToEnvironment: (environment) => environment.name === "client",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const svg = files.get(request.url ?? "");
        if (!svg) {
          return next();
        }
        response.setHeader("Content-Type", "image/svg+xml");
        response.end(svg);
      });
    },
    generateBundle() {
      for (const [url, source] of files) {
        this.emitFile({ type: "asset", fileName: url.slice(1), source });
      }
    },
  };
};

/**
 * What the page must know before its first paint: the stored colour mode, under the key
 * src/commands.ts saves, and whether this is Keweke's installed app.
 */
const firstPaint = (): Plugin => ({
  name: "site:first-paint",
  transformIndexHtml: () => [
    { tag: "script", children: themeModeScript(), injectTo: "head-prepend" },
    { tag: "script", children: installedScript, injectTo: "head-prepend" },
  ],
});

const sitemap = (): Plugin => ({
  name: "site:sitemap",
  applyToEnvironment: (environment) => environment.name === "client",
  generateBundle() {
    this.emitFile({
      type: "asset",
      fileName: "sitemap.xml",
      source: [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...indexedHrefs.map((href) => `  <url><loc>${ORIGIN}${href}</loc></url>`),
        "</urlset>",
        "",
      ].join("\n"),
    });
  },
});

/** The browser's half of the site. The Worker (src/worker.ts) fills index.html in per request. */
export default defineConfig({
  plugins: [
    tailwindcss(),
    sharedFonts(),
    atlasAssets(),
    firstPaint(),
    sitemap(),
    shareCards({
      site: { url: ORIGIN, name: "JFA.dev", byline: false },
      night: true,
      pages: () => [...cards],
    }),
    pwaManifest({
      name: "Jorge Fernando Álava",
      shortName: "JFA",
      description: "Small web tools I build and use",
    }),
  ],
});

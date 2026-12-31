import { pwaManifest } from "@jfa.dev/common/vite/pwa-manifest";
import { sharedFonts } from "@jfa.dev/common/vite/shared-fonts";
import { themeModeScript } from "@jfalava/ui-effect-ui/preferences";
import { shareCards } from "@jfalava/ui-og/vite";
import tailwindcss from "@tailwindcss/vite";
import type { Plugin } from "vite";
import { defineConfig } from "vite-plus";

import { installedScript } from "./src/keweke/installed.ts";
import { ORIGIN, cards, indexedHrefs } from "./src/share.ts";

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

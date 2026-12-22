import { pwaManifest } from "@jfa.dev/common/vite/pwa-manifest";
import { sharedFonts } from "@jfa.dev/common/vite/shared-fonts";
import { themeModeScript } from "@jfalava/ui-effect-ui/preferences";
import tailwindcss from "@tailwindcss/vite";
import type { Plugin } from "vite";
import { defineConfig } from "vite-plus";

import { installedScript } from "./src/keweke/installed.ts";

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

/** The browser's half of the site. The Worker (src/worker.ts) fills index.html in per request. */
export default defineConfig({
  plugins: [
    tailwindcss(),
    sharedFonts(),
    firstPaint(),
    pwaManifest({
      name: "Jorge Fernando Álava",
      shortName: "JFA",
      description: "Small web tools I build and use",
    }),
  ],
});

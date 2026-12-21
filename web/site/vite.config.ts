import { pwaManifest } from "@jfa.dev/common/vite/pwa-manifest";
import { sharedFonts } from "@jfa.dev/common/vite/shared-fonts";
import { themeModeScript } from "@jfalava/ui-effect-ui/preferences";
import tailwindcss from "@tailwindcss/vite";
import type { Plugin } from "vite";
import { defineConfig } from "vite-plus";

/** Paints the stored colour mode before first paint, under the key src/commands.ts saves. */
const themeMode = (): Plugin => ({
  name: "site:theme-mode",
  transformIndexHtml: () => [
    { tag: "script", children: themeModeScript(), injectTo: "head-prepend" },
  ],
});

/** The browser's half of the site. The Worker (src/worker.ts) fills index.html in per request. */
export default defineConfig({
  plugins: [
    tailwindcss(),
    sharedFonts(),
    themeMode(),
    pwaManifest({
      name: "Jorge Fernando Álava",
      shortName: "JFA",
      description: "Small web tools I build and use",
    }),
  ],
});

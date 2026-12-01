import path from "node:path";

import { pwaManifest } from "@jfa.dev/common/vite/pwa-manifest";
import { sharedFonts } from "@jfa.dev/common/vite/shared-fonts";
import { siteMeta } from "@jfa.dev/common/vite/site-meta";
import { sitemap } from "@jfa.dev/common/vite/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";

/**
 * Vite configuration for the landing application.
 * Configures plugins for React, TypeScript paths, Tailwind CSS, TanStack Start, and Cloudflare.
 *
 * @returns Vite configuration object
 */

export default defineConfig({
  plugins: [
    tailwindcss(),
    tanstackStart(),
    viteReact({ compiler: true }),
    sharedFonts(),
    pwaManifest({
      name: "Jorge Fernando Álava",
      shortName: "JFA",
      description: "Small web tools I build and use",
    }),
    siteMeta({
      title: "Jorge Fernando Álava",
      description: "Small web tools I build and use",
      pwa: true,
    }),
    sitemap(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
    tsconfigPaths: true,
  },
});

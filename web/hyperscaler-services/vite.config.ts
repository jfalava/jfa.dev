import path from "node:path";

import { pwaManifest } from "@jfa.dev/common/vite/pwa-manifest";
import { sharedFonts } from "@jfa.dev/common/vite/shared-fonts";
import { siteMeta } from "@jfa.dev/common/vite/site-meta";
import { sitemap } from "@jfa.dev/common/vite/sitemap";
import { packageTagline } from "@jfa.dev/common/web-packages";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";

const MOUNT_PATH = "/hyperscaler-services/";

/**
 * Vite configuration for the hyperscaler services application.
 * Configures plugins for React, TypeScript paths, Tailwind CSS, TanStack Start, and Cloudflare.
 *
 * @returns Vite configuration object
 */

export default defineConfig({
  base: MOUNT_PATH,
  plugins: [
    tailwindcss(),
    tanstackStart(),
    viteReact({ compiler: true }),
    sharedFonts(),
    pwaManifest({
      name: "Hyperscaler Services by JFA",
      shortName: "Hyperscaler Services",
      description: packageTagline("/hyperscaler-services"),
    }),
    siteMeta({
      title: "Hyperscaler Services by JFA",
      description: packageTagline("/hyperscaler-services"),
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

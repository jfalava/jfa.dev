import path from "node:path";

import { sharedFonts } from "@jfa.dev/common/vite/shared-fonts";
import { siteMeta } from "@jfa.dev/common/vite/site-meta";
import { sitemap } from "@jfa.dev/common/vite/sitemap";
import { packageTagline } from "@jfa.dev/common/web-packages";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";

const MOUNT_PATH = "/playlists/";

export default defineConfig({
  base: MOUNT_PATH,
  optimizeDeps: {
    exclude: ["cloudflare:workers"],
  },
  build: {
    rolldownOptions: {
      external: ["cloudflare:workers"],
    },
  },
  plugins: [
    tailwindcss(),
    tanstackStart(),
    viteReact({ compiler: true }),
    sharedFonts(),
    sitemap(),
    siteMeta({
      title: "PLAYLISTS by JFA",
      description: packageTagline("/playlists"),
      viewport: "width=device-width, initial-scale=1, viewport-fit=cover",
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
    tsconfigPaths: true,
  },
});

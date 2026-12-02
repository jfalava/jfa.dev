import path from "node:path";

import { contentCards } from "@jfa.dev/common/vite/content-cards";
import { sharedFonts } from "@jfa.dev/common/vite/shared-fonts";
import { siteMeta } from "@jfa.dev/common/vite/site-meta";
import { sitemap } from "@jfa.dev/common/vite/sitemap";
import { packageTagline } from "@jfa.dev/common/web-packages";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { fumadocsMdx } from "fumadocs-mdx/vite";
import { defineConfig } from "vite-plus";

/**
 * Vite configuration for the hyperscaler services application.
 * Configures plugins for Fumadocs MDX, Tailwind CSS, React, and TanStack Start.
 *
 * @returns Vite configuration object
 */

const MOUNT_PATH = "/docs/";

export default defineConfig({
  base: MOUNT_PATH,
  plugins: [
    fumadocsMdx(),
    tailwindcss(),
    tanstackStart(),
    viteReact({ compiler: true }),
    sharedFonts(),
    sitemap(),
    siteMeta({
      title: "DOCS by JFA",
      description: packageTagline("/docs"),
      cards: () => contentCards(path.resolve(import.meta.dirname, "content/docs")),
    }),
  ],
  optimizeDeps: {
    exclude: ["cloudflare:workers"],
  },
  build: {
    rolldownOptions: {
      external: ["cloudflare:workers"],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
    tsconfigPaths: true,
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime"],
  },
});

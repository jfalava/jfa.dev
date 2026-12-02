import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

import { pwaManifest } from "@jfa.dev/common/vite/pwa-manifest";
import { sharedFonts } from "@jfa.dev/common/vite/shared-fonts";
import { siteMeta } from "@jfa.dev/common/vite/site-meta";
import { sitemap } from "@jfa.dev/common/vite/sitemap";
import { packageTagline } from "@jfa.dev/common/web-packages";
import { transformSync } from "@nkzw/fbtee-compiler";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";
import type { Plugin } from "vite-plus";

import { routeCards } from "./src/app/lib/route-cards.ts";

const MOUNT_PATH = "/keweke/";

/**
 * Compiles `<fbt>`, `fbt()` and `fbs()` in Keweke's source, and compiles the
 * editable catalogs in translations/ into the runtime catalogs in
 * src/translations/ once per build or dev-server start. Collecting first keeps
 * the source strings in step with the code, so a stale catalog cannot ship.
 * Run `bun run i18n:prepare` to add new strings to translations/ for translating.
 *
 * This replaces @nkzw/vite-plugin-fbtee: its id filter only matches plain
 * .js/.jsx/.ts/.tsx ids, so it skips TanStack Router's code-split route modules
 * (`index.tsx?tsr-split=component`) and ships their `<fbt>` tags uncompiled.
 */
function fbtee(): Plugin {
  // Alchemy runs this config from iac/, whose PATH lacks this package's bin.
  const cli = path.join(
    path.dirname(createRequire(import.meta.url).resolve("@nkzw/fbtee-compiler")),
    "bin.mjs",
  );
  // SAFETY: Vite loads this config in Node or Bun, where the global `process` is a NodeJS.Process.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- @cloudflare/workers-types in this tsconfig redeclares `process` as `any`
  const nodeProcess = process as NodeJS.Process;
  let compiled = false;
  const run = (...args: Array<string>) => {
    const result = spawnSync(nodeProcess.execPath, [cli, ...args], {
      cwd: import.meta.dirname,
      stdio: "inherit",
    });
    if (result.status !== 0) {
      throw new Error(`fbtee ${args[0]} failed`);
    }
  };
  return {
    name: "keweke:fbtee",
    enforce: "pre",
    buildStart() {
      if (compiled) {
        return;
      }
      compiled = true;
      run("collect", "--src", "src", "--include-default-strings=false");
      run("translate", "--translations", "translations/*.json", "--output-dir", "src/translations");
    },
    transform: {
      filter: {
        code: /fbt|fbs/,
        id: { include: /\/src\/.*\.tsx?(\?.*)?$/, exclude: /\/node_modules\// },
      },
      handler(code, id) {
        const filename = id.split("?", 1)[0] ?? id;
        const result = transformSync(id, code, {
          lang: filename.endsWith(".tsx") ? "tsx" : "ts",
          sourcemap: true,
          sourceType: "module",
        });
        if (result.errors.length > 0) {
          throw new Error(result.errors.map(({ message }) => message).join("\n"));
        }
        return { code: result.code, map: result.map };
      },
    },
  };
}

export default defineConfig({
  base: MOUNT_PATH,
  server: {
    host: "0.0.0.0",
    allowedHosts: [".onamp.dev", ".amp.jfa.dev", ".e2b.app"],
  },
  plugins: [
    tailwindcss(),
    tanstackStart(),
    fbtee(),
    viteReact({ compiler: true }),
    sharedFonts(),
    pwaManifest({
      name: "KEWEKE by JFA",
      shortName: "KEWEKE",
      description: packageTagline("/keweke"),
    }),
    siteMeta({
      title: "KEWEKE by JFA",
      description: packageTagline("/keweke"),
      viewport: "width=device-width, initial-scale=1, viewport-fit=cover",
      pwa: true,
      cards: () => Object.values(routeCards),
    }),
    sitemap(),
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
  },
});

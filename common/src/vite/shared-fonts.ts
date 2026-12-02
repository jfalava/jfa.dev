import { createReadStream, existsSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { basename, join } from "node:path";

import type { Plugin } from "vite";

const PREFIX = "/shared/fonts/";
const fontsDirectory = join(import.meta.dirname, "../../../function/router/public/shared/fonts");
const BRAND_FONTS = "/@jfalava/ui-brand/fonts/";
const BRAND_FONT_URL = /url\(\s*["']?[^"')]*\/@jfalava\/ui-brand\/fonts\/([^"')]+?)["']?\s*\)/g;

function serveSharedFont(request: IncomingMessage, response: ServerResponse, next: () => void) {
  const pathname = request.url?.split("?")[0] ?? "";
  const file = join(fontsDirectory, basename(pathname));
  if (!pathname.startsWith(PREFIX) || !existsSync(file)) {
    next();
    return;
  }
  response.setHeader("Content-Type", "font/woff2");
  createReadStream(file).pipe(response);
}

/**
 * Fonts from `@jfalava/ui-brand` and `pretendard.css` live once at
 * `/shared/fonts/`, served by the router's asset layer in production. Builds
 * leave those URLs alone instead of warning that they do not resolve, and an
 * app's own dev and preview servers serve the same files so they keep their fonts.
 */
export function sharedFonts(): Array<Plugin> {
  return [
    {
      name: "jfa:shared-fonts",
      config: () => ({
        build: { rolldownOptions: { external: [/^\/shared\/fonts\//] } },
      }),
      configureServer(server) {
        server.middlewares.use(serveSharedFont);
      },
      configurePreviewServer(server) {
        server.middlewares.use(serveSharedFont);
      },
    },
    {
      // ui-brand names its fonts relative to itself, so Vite would copy them into every app.
      // After Tailwind inlines the brand's CSS (list this plugin after tailwindcss()), point
      // each font at the router's copy, which has the same content-hashed name.
      name: "jfa:shared-fonts:brand",
      enforce: "pre",
      transform(code, id) {
        if (!id.split("?")[0]?.endsWith(".css") || !code.includes(BRAND_FONTS)) {
          return;
        }
        return code.replaceAll(BRAND_FONT_URL, (_url, name: string) => {
          if (!existsSync(join(fontsDirectory, name))) {
            this.error(
              `@jfalava/ui-brand font ${name} is missing from function/router/public/shared/fonts/; copy it from the package`,
            );
          }
          return `url("${PREFIX}${name}")`;
        });
      },
    },
  ];
}

import { existsSync } from "node:fs";
import { join } from "node:path";

import type { Plugin } from "vite";

const PREFIX = "/shared/fonts/";
const fontsDirectory = join(import.meta.dirname, "../../../web/site/public/shared/fonts");
const BRAND_FONTS = "/@jfalava/ui-brand/fonts/";
const BRAND_FONT_URL = /url\(\s*["']?[^"')]*\/@jfalava\/ui-brand\/fonts\/([^"')]+?)["']?\s*\)/g;

/**
 * `@jfalava/ui-brand` names its fonts relative to itself, so Vite would copy them into the
 * build under other names. After Tailwind inlines the brand's CSS (list this plugin after
 * tailwindcss()), this points each font at the site's own copy in `/shared/fonts/`, which has the
 * same content-hashed name and keeps its address from one build to the next.
 */
export function sharedFonts(): Plugin {
  return {
    name: "jfa:shared-fonts",
    enforce: "pre",
    transform(code, id) {
      if (!id.split("?")[0]?.endsWith(".css") || !code.includes(BRAND_FONTS)) {
        return;
      }
      return code.replaceAll(BRAND_FONT_URL, (_url, name: string) => {
        if (!existsSync(join(fontsDirectory, name))) {
          this.error(
            `@jfalava/ui-brand font ${name} is missing from web/site/public/shared/fonts/; copy it from the package`,
          );
        }
        return `url("${PREFIX}${name}")`;
      });
    },
  };
}

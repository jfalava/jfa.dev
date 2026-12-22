import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const repositoryRoot = join(import.meta.dirname, "../../..");
const fontsDirectory = join(import.meta.dirname, "../public/shared/fonts");
const stylesheet = "common/src/pretendard.css";
// The Vite build points @jfalava/ui-brand's fonts at /shared/fonts/<same name>.
const brandFonts = join(
  dirname(
    createRequire(join(import.meta.dirname, "../package.json")).resolve(
      "@jfalava/ui-brand/fonts.css",
    ),
  ),
  "fonts",
);

function referencedFonts(): Array<string> {
  const css = readFileSync(join(repositoryRoot, stylesheet), "utf8");
  return [...css.matchAll(/url\("?\/shared\/fonts\/([^"')]+)/g)].map((match) => match[1] ?? "");
}

describe("shared fonts", () => {
  test("serves every font the Pretendard stylesheet references", () => {
    const files = new Set(readdirSync(fontsDirectory));
    const fonts = referencedFonts();
    expect(fonts.length).toBeGreaterThan(0);
    for (const font of fonts) {
      expect(files.has(font), font).toBe(true);
    }
  });

  test("serves every @jfalava/ui-brand font with the package's bytes", () => {
    const fonts = readdirSync(brandFonts);
    expect(fonts.length).toBeGreaterThan(0);
    for (const font of fonts) {
      expect(
        readFileSync(join(fontsDirectory, font)).equals(readFileSync(join(brandFonts, font))),
        font,
      ).toBe(true);
    }
  });

  // The asset layer caches these for a year, so a changed file must get a new name.
  test("names each font by its content hash", () => {
    for (const file of readdirSync(fontsDirectory)) {
      const hash = /-([0-9a-f]{10})\.\w+$/.exec(file)?.[1];
      const digest = createHash("sha256")
        .update(readFileSync(join(fontsDirectory, file)))
        .digest("hex");
      expect(hash, file).toBe(digest.slice(0, 10));
    }
  });
});

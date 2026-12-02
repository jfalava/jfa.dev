import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { listContentFiles } from "./sitemap-internal.ts";

import type { ShareCard } from "@jfalava/ui-og";
import * as Schema from "effect/Schema";

/**
 * Share cards for a Fumadocs content directory, for `siteMeta({ cards })`:
 * one per MDX/MD page, at the path the page is served at, with its
 * frontmatter title and description and its folder's `meta.json` title as the
 * section. Read from the files because Fumadocs' loader only runs inside the
 * app's own build.
 */

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---/;

const folderMeta = Schema.fromJsonString(Schema.Struct({ title: Schema.optional(Schema.String) }));

/** A one-line frontmatter value, without the quotes YAML allows around it. */
function frontmatterValue(source: string, key: string): string | undefined {
  const block = FRONTMATTER.exec(source)?.[1] ?? "";
  const line = new RegExp(`^${key}:[ \\t]*(.*)$`, "m").exec(block)?.[1]?.trim();
  if (!line) {
    return undefined;
  }
  const quoted = /^(["'])(.*)\1$/.exec(line);
  return quoted?.[2] ?? line;
}

/** The `title` of the `meta.json` beside a page, which Fumadocs shows as its folder. */
function folderTitle(file: string): string | undefined {
  const metaFile = path.join(path.dirname(file), "meta.json");
  if (!existsSync(metaFile)) {
    return undefined;
  }
  return Schema.decodeUnknownSync(folderMeta)(readFileSync(metaFile, "utf8")).title;
}

/**
 * @param contentDir - The Fumadocs content directory, such as `content/docs`.
 * @returns One share card per page; throws when a page has no frontmatter title.
 */
export function contentCards(contentDir: string): Array<ShareCard> {
  return listContentFiles(contentDir).map(({ file, path: pagePath }) => {
    const source = readFileSync(file, "utf8");
    const title = frontmatterValue(source, "title");
    if (!title) {
      throw new Error(`${file} has no frontmatter title for its share card`);
    }
    return {
      path: pagePath,
      title,
      section: folderTitle(file),
      description: frontmatterValue(source, "description"),
    };
  });
}

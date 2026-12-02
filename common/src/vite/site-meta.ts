import { toMountPath } from "./sitemap-internal.ts";

import type { ShareCard } from "@jfalava/ui-og";
import { cardFile } from "@jfalava/ui-og/paths";
import { shareCards } from "@jfalava/ui-og/vite";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type { Plugin } from "vite";

/**
 * Shared root-route head metadata generator for TanStack Start workers.
 *
 * Each app declares its site metadata once in `vite.config.ts`; the plugin
 * computes the full root-route `head()` output (title, description, Open
 * Graph, Twitter card, canonical URL, rel=me identity links, and optional
 * PWA links) at build time and inlines it via `define`. The app's root route
 * then imports `siteHead()` from `@jfa.dev/common/site-head` and returns it.
 * Child routes keep overriding any entry through TanStack Router's normal
 * head merging, exactly as they do today.
 *
 * It also draws the app's share cards (`@jfalava/ui-og`) at build time: one
 * for the app itself, which the root head's og:image points at, and one for
 * each page the app lists in `cards`. A child route points at its own card
 * with `cardMeta()` from `@jfa.dev/common/site-head`.
 */

const DEFAULT_ORIGIN = "https://jfa.dev";
const DEFAULT_THEME_COLOR = "oklch(0.511 0.262 276.966)";
const AUTHOR = "Jorge Fernando Álava";
const SITE_NAME = "JFA";

/** Identity URLs every worker advertises via rel=me. */
const REL_ME_URLS = [
  "https://github.com/jfalava",
  "https://bsky.app/profile/jfa.dev",
  "https://x.com/jorgefalava",
] as const;

/**
 * Author identity advertised via the fediverse:creator meta tag on every
 * worker. Mastodon only renders the tag for resolvable "@user@instance"
 * handles; this Bluesky profile URL is a placeholder until a fediverse
 * handle exists.
 */
const FEDIVERSE_CREATOR = "https://bsky.app/profile/jfa.dev";

const stringRecordSchema = Schema.Record(Schema.String, Schema.String);

/** Check that mirrors `z.url()`: the value must parse as an absolute URL. */
const isHttpUrl = Schema.makeFilter((url: string) =>
  url.startsWith("http://") || url.startsWith("https://") ? undefined : false,
);

const siteMetaOptionsSchema = Schema.Struct({
  /** Page title; also used for og:title and twitter:title. */
  title: Schema.String.check(Schema.isMinLength(1)),
  /** Page description; also used for og:description and twitter:description. */
  description: Schema.String.check(Schema.isMinLength(1)),
  /** Public origin canonical URLs are built from. */
  origin: Schema.String.check(isHttpUrl).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(DEFAULT_ORIGIN)),
  ),
  /** Viewport meta content; defaults to "width=device-width, initial-scale=1". */
  viewport: Schema.String.pipe(
    Schema.withDecodingDefaultKey(Effect.succeed("width=device-width, initial-scale=1")),
  ),
  /** Theme color emitted as the `theme-color` meta tag. */
  themeColor: Schema.String.pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(DEFAULT_THEME_COLOR)),
  ),
  /** Adds manifest, favicon, and apple-touch-icon links at the mount path. */
  pwa: Schema.Boolean.pipe(Schema.withDecodingDefaultKey(Effect.succeed(false))),
  /** Extra meta tags appended after the generated ones. */
  meta: Schema.Array(stringRecordSchema).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
  /** Extra link tags appended after the generated ones. */
  links: Schema.Array(stringRecordSchema).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
});

export type SiteMetaOptions = Schema.Codec.Encoded<typeof siteMetaOptionsSchema> & {
  /**
   * Pages besides the app's root that get their own share card, with
   * mount-relative paths as the router sees them, such as "/user".
   */
  cards?: () => Array<ShareCard> | Promise<Array<ShareCard>>;
};

/**
 * Titles such as "DOCS by JFA" name the app on its cards without the byline: the app's own card
 * titles itself "DOCS", and its page cards show "DOCS by JFA" in the panel.
 */
const BYLINE = " by JFA";
/** The panel of each app's own card. */
const CARD_SITE_NAME = "JFA.dev";

type SiteHeadTag = Record<string, string>;

type SiteHead = {
  meta: Array<SiteHeadTag>;
  links: Array<SiteHeadTag>;
};

/**
 * Builds the complete root-route head output for the given options and mount
 * path.
 *
 * @param options - Validated site meta options.
 * @param mountPath - Normalized mount path with trailing slash, e.g. "/docs/".
 * @returns The head object consumed by TanStack Router's `head` function.
 */
function buildHead(
  options: Schema.Schema.Type<typeof siteMetaOptionsSchema>,
  mountPath: string,
): SiteHead {
  const canonical = `${options.origin}${mountPath}`;
  const image = `${canonical}${cardFile("/")}`;
  const meta: Array<SiteHeadTag> = [
    // oxlint-disable-next-line unicorn/text-encoding-identifier-case -- HTML requires the meta charset value "utf-8"
    { charSet: "utf-8" },
    { name: "viewport", content: options.viewport },
    { title: options.title },
    { name: "description", content: options.description },
    { name: "author", content: AUTHOR },
    { name: "theme-color", content: options.themeColor },
    { name: "fediverse:creator", content: FEDIVERSE_CREATOR },
    { property: "og:title", content: options.title },
    { property: "og:description", content: options.description },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:url", content: canonical },
    { property: "og:image", content: image },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: options.title },
    { name: "twitter:description", content: options.description },
    ...options.meta,
  ];

  const links: Array<SiteHeadTag> = [
    { rel: "canonical", href: canonical },
    ...REL_ME_URLS.map((href) => ({ rel: "me", href })),
  ];
  if (options.pwa) {
    links.push(
      { rel: "manifest", href: `${mountPath}manifest.json` },
      { rel: "icon", href: `${mountPath}favicon.ico`, type: "image/x-icon" },
      {
        rel: "apple-touch-icon",
        href: `${mountPath}apple-touch-icon.png`,
      },
    );
  }
  links.push(...options.links);

  return { meta, links };
}

/**
 * Vite plugins that inline the root-route head metadata and draw the app's
 * share cards at build time.
 *
 * @param options - Per-app site metadata (title, description, origin, pwa, extra meta/links) and the pages with their own cards.
 * @returns Vite plugins defining `__JFA_SITE_HEAD__` and `__JFA_SITE_URL__` for `@jfa.dev/common/site-head`, and emitting `og/*.png`.
 */
export function siteMeta({ cards, ...options }: SiteMetaOptions): Array<Plugin> {
  const parsed = Schema.decodeSync(siteMetaOptionsSchema)(options);
  const bylined = parsed.title.endsWith(BYLINE);
  const appName = bylined ? parsed.title.slice(0, -BYLINE.length) : parsed.title;

  return [
    {
      name: "jfa-dev:site-meta",
      config(userConfig) {
        // userConfig.base can be a string, false, or a function; anything that
        // is not a mount path string falls back to the root mount.
        const base = typeof userConfig.base === "string" ? userConfig.base : "/";
        const mountPath = toMountPath(base);
        const head = buildHead(parsed, mountPath);
        return {
          define: {
            __JFA_SITE_HEAD__: JSON.stringify(head),
            __JFA_SITE_URL__: JSON.stringify(`${parsed.origin}${mountPath}`),
          },
        };
      },
    },
    // The app's own card names the app in its title, so its panel names the site instead of
    // repeating the app's name.
    shareCards({
      site: { url: parsed.origin, name: CARD_SITE_NAME, byline: false },
      pages: () => [{ path: "/", title: appName, description: parsed.description }],
    }),
    shareCards({
      site: { url: parsed.origin, name: appName, byline: bylined ? BYLINE.trim() : false },
      pages: async () => (await cards?.()) ?? [],
    }),
  ];
}

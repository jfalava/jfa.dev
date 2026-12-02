/**
 * Root-route head metadata generated at build time by the `siteMeta` Vite
 * plugin (`@jfa.dev/common/vite/site-meta`). The plugin validates the per-app
 * options and inlines the final head output as the `__JFA_SITE_HEAD__`
 * constant, so apps only declare their metadata once in `vite.config.ts`.
 */

import { cardFile } from "@jfalava/ui-og/paths";

/** A single meta tag entry accepted by TanStack Router's `head` function. */
export type SiteMetaTag =
  | { charSet: string }
  | { title: string }
  | { name: string; content: string }
  | { property: string; content: string };

/** A single link tag entry accepted by TanStack Router's `head` function. */
export type SiteLinkTag = { rel: string; href: string } & Record<string, string | undefined>;

/** The complete root-route head output. */
export type SiteHead = {
  meta: Array<SiteMetaTag>;
  links: Array<SiteLinkTag>;
};

// Inlined by the siteMeta Vite plugin as an object literal via `define`.
declare const __JFA_SITE_HEAD__: SiteHead;
// The app's public URL, origin and mount, such as "https://jfa.dev/docs/".
declare const __JFA_SITE_URL__: string;

const SITE_HEAD = __JFA_SITE_HEAD__;
const SITE_URL = __JFA_SITE_URL__;

/**
 * Returns the build-time generated root-route head for `createRootRoute`,
 * optionally appending app-specific meta and link tags (e.g. the app
 * stylesheet link).
 *
 * @param extra - Additional meta and link tags appended to the generated ones.
 * @returns The head object with meta and link tags for the root route.
 */
export function siteHead(extra?: {
  meta?: Array<SiteMetaTag>;
  links?: Array<SiteLinkTag>;
}): SiteHead {
  return {
    meta: [...SITE_HEAD.meta, ...(extra?.meta ?? [])],
    links: [...SITE_HEAD.links, ...(extra?.links ?? [])],
  };
}

/**
 * Meta tags pointing a child route at its own share card, which the siteMeta
 * plugin drew for the same mount-relative path (its `cards` option).
 *
 * @param path - The route's mount-relative path, such as "/user".
 * @returns og:image and twitter:card tags that override the root's.
 */
export function cardMeta(path: string): Array<SiteMetaTag> {
  return [
    { property: "og:image", content: `${SITE_URL}${cardFile(path)}` },
    { name: "twitter:card", content: "summary_large_image" },
  ];
}

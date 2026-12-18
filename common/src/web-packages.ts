/** A web package mounted by the router worker. */
export interface WebPackage {
  /** Public mount path of the package. */
  path: string;
  /** Display title of the package. */
  title: string;
  /**
   * One plain sentence saying what the package is. The single source for the
   * header subtitle, the brand switcher row, the meta description and the
   * landing page's tool list, so every surface describes the app the same way.
   */
  tagline: string;
  /**
   * Where links to the package go when it lives off jfa.dev, such as
   * `https://ui.jfa.dev/`. The switcher links there instead of the mount, and
   * the shared sitemap leaves the mount out.
   */
  href?: string;
  /** Mount-relative route prefixes omitted from the shared sitemap. */
  sitemapExclude?: Array<string>;
  /** Directory of content pages, relative to the package root. */
  sitemapContentDir?: string;
  /** Mount-relative paths disallowed by the shared robots.txt. */
  robotsDisallow?: Array<string>;
  /**
   * Show the package-home shortcut in `SiteHeader`. Set for packages with
   * slug/id routes (deep links with no other escape hatch). Omit elsewhere
   * so the home icon only appears where it can do something useful.
   */
  showHomeLink?: boolean;
}

/**
 * Registry of every web package mounted on jfa.dev, mirroring the route
 * definitions in `iac/src/config.ts`. Consumed by the shared `SiteHeader`
 * brand switcher, each app's `siteMeta` description and the landing page;
 * keep both in sync when adding or moving mounts.
 */
export const webPackages: Array<WebPackage> = [
  {
    path: "/",
    title: "Landing",
    tagline: "Ego page",
  },
  {
    path: "/opengraph",
    title: "OpenGraph",
    tagline: "Design OpenGraph images and social banners in a layer editor",
  },
  {
    path: "/hyperscaler-services",
    title: "Hyperscaler Services",
    tagline: "Find the equivalent service on AWS, Azure, GCP, Oracle Cloud and Cloudflare",
  },
  {
    path: "/keweke",
    title: "KEWEKE",
    tagline: "Yet another collaborative shopping list",
    showHomeLink: true,
    sitemapExclude: ["/admin"],
    robotsDisallow: ["/user"],
  },
  {
    path: "/docs",
    title: "DOCS",
    tagline: "How (some of) the web apps work",
    sitemapContentDir: "content/docs",
  },
  {
    path: "/playlists",
    title: "PLAYLISTS",
    tagline: "My music taste is SO much better than yours",
  },
  {
    path: "/branding",
    title: "Branding",
    tagline: "The shared UI kit behind every app",
    href: "https://ui.jfa.dev/",
  },
];

/**
 * Returns the tagline of the package mounted at `path`.
 *
 * @param path - Mount path as listed in `webPackages`, such as `/keweke`.
 * @returns The package's tagline.
 */
export function packageTagline(path: string): string {
  const webPackage = webPackages.find((candidate) => candidate.path === path);
  if (!webPackage) {
    throw new Error(`No web package is mounted at ${path}`);
  }
  return webPackage.tagline;
}

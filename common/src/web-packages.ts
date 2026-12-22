/**
 * One plain sentence saying what each app is, by its path: the site's descriptions, its link
 * previews and its share cards all use it. Keep the root README's list in sync.
 */
const taglines = {
  "/opengraph": "Design OpenGraph images and social banners in a layer editor",
  "/hyperscaler-services":
    "Find the equivalent service on AWS, Azure, GCP, Oracle Cloud and Cloudflare",
  "/keweke": "Yet another collaborative shopping list",
  "/playlists": "My music taste is SO much better than yours",
} as const;

export const packageTagline = (path: keyof typeof taglines): string => taglines[path];

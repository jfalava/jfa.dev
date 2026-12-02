import type { ShareCard } from "@jfalava/ui-og";

/**
 * Share cards the Branding page shows, drawn at build time by `@jfalava/ui-og/vite` like every
 * app's own card: `vite.config.ts` hands `bylined` to `siteMeta({ cards })`, which draws them as
 * "BRANDING by JFA", and `plain` to a second `shareCards` without a byline, as the landing does.
 * The dev server draws none.
 */
export const cardSpecimens = {
  bylined: [
    {
      path: "/cards/page",
      title: "Weekend groceries",
      section: "Lists",
      description: "A page card: the section joins the crumb, and the description takes two lines.",
    },
    {
      path: "/cards/long-title",
      title: "Shared shopping lists that friends tick off together, live",
      description: "Long titles shrink to fit three lines.",
    },
  ],
  plain: [
    {
      path: "/cards/plain",
      title: "Jorge Fernando Álava",
      description: "Small web tools I build and use",
    },
  ],
} satisfies Record<string, Array<ShareCard>>;

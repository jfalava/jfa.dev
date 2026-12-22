import { packageTagline } from "@jfa.dev/common/web-packages";
import { cardFile } from "@jfalava/ui-og/paths";
import { Schema } from "effect";

import { DEFAULT_PLAYLIST, PlaylistId, playlists } from "./playlists/catalog.ts";
import { SiteRoute, hrefOf } from "./routes.ts";
import { sectionOf, sections } from "./sections.ts";
import type { Section } from "./sections.ts";

/**
 * What the site tells link previews and search engines about its pages. vite.config.ts draws the
 * cards and writes the sitemap from the lists here, and App.ts prints each page's tags.
 */

export const ORIGIN = "https://jfa.dev";

/** A published list as its link's preview names it. The server alone reads one. */
export const SharedList = Schema.Struct({
  /** The id or alias in the link. */
  address: Schema.String,
  title: Schema.String,
  description: Schema.String,
});
export type SharedList = typeof SharedList.Type;

type Card = Readonly<{ path: string; title: string; section?: string; description: string }>;

const appCard = ({ tag, href, label, title, description }: Section): Card => ({
  path: href,
  title: tag === "Home" ? title : label,
  description,
});

const playlistCard = (id: PlaylistId): Card => ({
  path: `/playlists/${id}`,
  title: playlists[id].label,
  section: "Playlists",
  description: packageTagline("/playlists"),
});

/** Every list's card. One with the list's own title would have to be drawn on request. */
const listCard: Card = {
  path: "/keweke/list",
  title: "Shopping list",
  section: "KEWEKE",
  description: "A KEWEKE list that friends add to and tick off together, live.",
};

/** The playlists with an address of their own: the section's address shows the default one. */
const ownPlaylists = PlaylistId.literals.filter((id) => id !== DEFAULT_PLAYLIST);

export const cards: ReadonlyArray<Card> = [
  ...sections.map(appCard),
  ...ownPlaylists.map(playlistCard),
  listCard,
];

/** The pages that search engines index. */
export const indexedHrefs: ReadonlyArray<string> = [
  ...sections.map(({ href }) => href),
  ...ownPlaylists.map((id) => hrefOf(SiteRoute.Playlists({ search: { list: id } }))),
];

export type Preview = Readonly<{
  title: string;
  description: string;
  url: string;
  /** The card's address. */
  image: string;
  isIndexed: boolean;
}>;

/** A page's preview, or undefined where there is no page. */
export const previewOf = (route: SiteRoute, shared: SharedList | null): Preview | undefined => {
  const section = sectionOf(route);
  if (section === undefined) {
    return undefined;
  }
  const preview = (href: string, card: Card, over: Partial<Preview> = {}): Preview => ({
    title: section.title,
    description: section.description,
    url: ORIGIN + href,
    image: `${ORIGIN}/${cardFile(card.path)}`,
    isIndexed: true,
    ...over,
  });
  switch (route._tag) {
    case "KewekeList": {
      const { address } = route.params;
      return preview(hrefOf(SiteRoute.KewekeList({ params: { address }, search: {} })), listCard, {
        ...(shared?.address === address
          ? { title: `${shared.title} · ${section.title}`, description: shared.description }
          : null),
        isIndexed: false,
      });
    }
    // These are the visitor's own, so a link to one shows only the app.
    case "Canvas":
    case "KewekeUser":
      return preview(section.href, appCard(section), { isIndexed: false });
    case "Playlists": {
      const { list = DEFAULT_PLAYLIST } = route.search;
      return list === DEFAULT_PLAYLIST
        ? preview(section.href, appCard(section))
        : preview(hrefOf(SiteRoute.Playlists({ search: { list } })), playlistCard(list), {
            title: `${playlists[list].label} · ${section.title}`,
          });
    }
    // A search is the same page to a search engine.
    default:
      return preview(section.href, appCard(section));
  }
};

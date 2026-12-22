import CloudServerIcon from "@hugeicons/core-free-icons/CloudServerIcon";
import Home01Icon from "@hugeicons/core-free-icons/Home01Icon";
import CanvasIcon from "@hugeicons/core-free-icons/ImageCompositionIcon";
import Playlist01Icon from "@hugeicons/core-free-icons/Playlist01Icon";
import { webPackages } from "@jfa.dev/common/web-packages";
import type { IconData } from "@jfalava/ui-effect-ui/icon";
import type { Result } from "@jfalava/ui-effect-ui/omnibar";

import { DEFAULT_PLAYLIST, PlaylistId, playlists } from "./playlists/catalog.ts";
import { SiteRoute, hrefOf } from "./routes.ts";

/** The apps on this page, as the sidebar, the tabs, the palette and the share cards name them. */

const taglineOf = (path: string) => {
  const found = webPackages.find((webPackage) => webPackage.path === path);
  if (found === undefined) {
    throw new Error(`web-packages.ts lists no app at ${path}`);
  }
  return found.tagline;
};

type SectionTag = Exclude<SiteRoute["_tag"], "Canvas" | "NotFound">;

export type Section = Readonly<{
  tag: SectionTag;
  href: string;
  label: string;
  /** The document's title. */
  title: string;
  description: string;
  icon: IconData;
}>;

const home: Section = {
  tag: "Home",
  href: hrefOf(SiteRoute.Home()),
  label: "Home",
  title: "Jorge Fernando Álava",
  description: "Small web tools I build and use",
  icon: Home01Icon,
};

/** Every app but Home, in the sidebar's order. */
export const apps: ReadonlyArray<Section> = [
  {
    tag: "Services",
    href: hrefOf(SiteRoute.Services({ search: {} })),
    label: "Hyperscaler services",
    title: "Hyperscaler Services by JFA",
    description: taglineOf("/hyperscaler-services"),
    icon: CloudServerIcon,
  },
  {
    tag: "Playlists",
    href: hrefOf(SiteRoute.Playlists({ search: {} })),
    label: "Playlists",
    title: "Playlists by JFA",
    description: taglineOf("/playlists"),
    icon: Playlist01Icon,
  },
  {
    tag: "Canvases",
    href: hrefOf(SiteRoute.Canvases()),
    label: "OpenGraph",
    title: "OpenGraph by JFA",
    description: taglineOf("/opengraph"),
    icon: CanvasIcon,
  },
];

export const sections: ReadonlyArray<Section> = [home, ...apps];

/** The section a route belongs to: a canvas is in OpenGraph's. */
export const sectionOf = (route: SiteRoute): Section | undefined => {
  const tag = route._tag === "Canvas" ? "Canvases" : route._tag;
  return sections.find((section) => section.tag === tag);
};

/** The names of this browser's canvases by id, once they are read. */
export type CanvasNames = ReadonlyMap<string, string>;

/**
 * What a tab is called in the strip: a search names it by its text, a playlist or a canvas by its
 * name.
 */
export const labelOf = (route: SiteRoute, canvases: CanvasNames): string => {
  if (route._tag === "Canvas") {
    return canvases.get(route.params.id) ?? "Canvas";
  }
  if (route._tag === "Playlists" && route.search.list !== undefined) {
    return playlists[route.search.list].label;
  }
  const query = route._tag === "Services" ? route.search.q?.trim() : undefined;
  return query ? `Services: ${query}` : (sectionOf(route)?.label ?? "Page not found");
};

/** The sections as the palette and a page's search list them. */
export const sectionResults: ReadonlyArray<Result> = sections.map((section) => ({
  key: section.href,
  kind: "page",
  title: section.label,
  meta: section.description,
  href: section.href,
  thumb: null,
  pills: [],
}));

/** Every playlist but the one its section opens on, for the palette to go straight to. */
export const playlistResults: ReadonlyArray<Result> = PlaylistId.literals
  .filter((id) => id !== DEFAULT_PLAYLIST)
  .map((id) => {
    const href = hrefOf(SiteRoute.Playlists({ search: { list: id } }));
    return {
      key: href,
      kind: "page",
      title: playlists[id].label,
      meta: "Playlist",
      href,
      thumb: null,
      pills: [],
    };
  });

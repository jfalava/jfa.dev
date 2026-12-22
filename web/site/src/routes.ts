import { Schema } from "effect";
import { Route } from "effect/ui";

import { PlaylistId } from "./playlists/catalog.ts";
import { ServiceProvider } from "./services/catalog.ts";

/**
 * The site's routes: every app is a section of this one page, and each tab holds one of these.
 * The address is always the focused tab's route.
 */

/** Free text in a search param. Longer text is refused rather than kept in every saved tab. */
const Text = Schema.optional(Schema.String.check(Schema.isMaxLength(200)));

export const SiteRoute = Route.union({
  Home: Route.make("/"),
  Services: Route.make("/hyperscaler-services", {
    search: { q: Text, provider: Schema.optional(ServiceProvider), category: Text },
  }),
  Playlists: Route.make("/playlists", { search: { list: Schema.optional(PlaylistId) } }),
  Canvases: Route.make("/opengraph"),
  Canvas: Route.make("/opengraph/:id", { params: { id: Schema.String } }),
  KewekeLists: Route.make("/keweke"),
  KewekeUser: Route.make("/keweke/user"),
  /** A shopping list by its id or its alias, on the items to buy or the ones already bought. */
  KewekeList: Route.make("/keweke/:address", {
    params: { address: Schema.String },
    search: { tab: Schema.optional(Schema.Literal("inventory")) },
  }),
  NotFound: Route.make("/*"),
});
export type SiteRoute = typeof SiteRoute.Type;

/** A route's full href, the identity that tabs and their histories compare by. */
export const hrefOf = (route: SiteRoute): string => SiteRoute.print(route);

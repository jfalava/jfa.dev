import { Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { GetRepositories } from "./data.ts";
import { SiteFooter } from "./Footer.ts";
import { Locale } from "./keweke/text/locale.ts";
import { Home } from "./pages/Home.ts";
import { SiteRoute } from "./routes.ts";
import { ServiceProvider } from "./services/catalog.ts";

/** Each section's code loads when a tab first shows it. */
const ServicesPage = Component.lazy("ServicesPage", () =>
  import("./pages/ServicesPage.ts").then((module) => module.ServicesPage),
);
const PlaylistsPage = Component.lazy("PlaylistsPage", () =>
  import("./pages/PlaylistsPage.ts").then((module) => module.PlaylistsPage),
);

const CanvasesPage = Component.lazy("CanvasesPage", () =>
  import("./pages/CanvasesPage.ts").then((module) => module.CanvasesPage),
);
const CanvasPage = Component.lazy("CanvasPage", () =>
  import("./pages/CanvasPage.ts").then((module) => module.CanvasPage),
);

const KewekeListsPage = Component.lazy("KewekeListsPage", () =>
  import("./pages/KewekeListsPage.ts").then((module) => module.KewekeListsPage),
);
const KewekeListPage = Component.lazy("KewekeListPage", () =>
  import("./pages/KewekeListPage.ts").then((module) => module.KewekeListPage),
);
const KewekeUserPage = Component.lazy("KewekeUserPage", () =>
  import("./pages/KewekeUserPage.ts").then((module) => module.KewekeUserPage),
);

/** What a page asks of the shell, which receives these as its own Messages. */
export const PageEvents = UiSchema.TaggedEnum({
  /** The page changed its own route in `tab`, such as its search. */
  RewroteRoute: { tab: Schema.String, route: SiteRoute },
  FollowedLink: { href: Schema.String, isNewTab: Schema.Boolean },
  /** A provider's column moved. Every tab shows the services in this one order. */
  MovedProvider: { order: Schema.Array(ServiceProvider) },
});

/** One tab's page. The shell keeps a panel mounted while its tab is hidden, so it keeps its state. */
export const TabPanel = Html.component({
  name: "TabPanel",
  props: Schema.Struct({
    tab: Schema.String,
    route: SiteRoute,
    /** Keweke's language. The other pages are in English. */
    locale: Locale,
    providerOrder: Schema.Array(ServiceProvider),
    isShown: Schema.Boolean,
    /** Whether this tab takes its page's shortcuts: it is focused and the palette is closed. */
    isFocused: Schema.Boolean,
  }),
  model: Schema.Struct({}),
  message: PageEvents,
  events: PageEvents,
  queries: {
    repositories: {
      query: GetRepositories,
      args: ({ props }) => (props.route._tag === "Home" && props.isShown ? {} : undefined),
    },
  },
}).make({
  init: () => ({}),
  update: {
    RewroteRoute: ($, rewrote) => $.emit(PageEvents.RewroteRoute(rewrote)),
    FollowedLink: ($, link) => $.emit(PageEvents.FollowedLink(link)),
    MovedProvider: ($, moved) => $.emit(PageEvents.MovedProvider(moved)),
  },
  view: (h) => {
    const { tab, route, locale, providerOrder, isShown, isFocused } = h.props;
    // A new path mounts a fresh page; a change to the search alone updates it in place.
    const key = SiteRoute.printPath(route);
    const fallback = (result: { readonly _tag: string }) =>
      h.p
        .class("p-6 text-sm text-muted-foreground")
        .children(result._tag === "Failure" ? "This page didn’t load. Reload to try again." : "");
    const onEmit = {
      Navigated: (navigation: { readonly href: string; readonly isNewTab: boolean }) =>
        PageEvents.FollowedLink(navigation),
    };
    return SiteRoute.match(route, {
      Home: () => Home(h, h.queries.repositories, tab),
      Services: (services) =>
        ServicesPage(h, {
          key,
          props: { route: services, providerOrder },
          onEmit: { MovedProvider: (moved) => PageEvents.MovedProvider(moved) },
          fallback,
        }),
      Playlists: ({ search }) =>
        PlaylistsPage(h, { key, props: { list: search.list, isShown }, fallback }),
      Canvases: () => CanvasesPage(h, { key, props: { isShown }, onEmit, fallback }),
      Canvas: ({ params: { id } }) =>
        CanvasPage(h, { key, props: { scope: tab, id, isFocused }, onEmit, fallback }),
      KewekeLists: () =>
        KewekeListsPage(h, {
          key,
          props: { scope: tab, locale, isShown, isFocused },
          onEmit,
          fallback,
        }),
      KewekeUser: () => KewekeUserPage(h, { key, props: { scope: tab, locale }, fallback }),
      KewekeList: ({ params: { address }, search }) =>
        KewekeListPage(h, {
          key,
          props: {
            scope: tab,
            address,
            isInventory: search.tab === "inventory",
            locale,
            isFocused,
          },
          onEmit: { Rewrote: ({ route: next }) => PageEvents.RewroteRoute({ tab, route: next }) },
          fallback,
        }),
      NotFound: () =>
        h.div
          .class("flex h-full min-h-0 flex-col")
          .children(
            h.div
              .class(
                "grid min-h-0 flex-1 place-content-center justify-items-center gap-4 p-6 text-center",
              )
              .children(
                h.h1.class("text-lg font-semibold tracking-tight").children("Page not found"),
                h.a
                  .class("ui-button")
                  .attr("href", SiteRoute.print(SiteRoute.Home()))
                  .children("Home"),
              ),
            SiteFooter(h),
          ),
    });
  },
});

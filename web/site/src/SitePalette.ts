import { Kbd, isMac } from "@jfalava/ui-effect-ui/hotkeys";
import { Omnibar, Result, Suggestions } from "@jfalava/ui-effect-ui/omnibar";
import type { SourceResults } from "@jfalava/ui-effect-ui/omnibar";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { Dialog } from "effect/ui/kit";

import { SearchServices } from "./data.ts";
import { SiteRoute, hrefOf } from "./routes.ts";
import { ServiceProvider, providerLabels } from "./services/catalog.ts";

/**
 * The command palette: ui-effect-ui's Omnibar in a dialog, as its CommandPalette draws it, plus
 * the hyperscaler catalog. On the catalog's page it opens on the catalog alone, and a switch over
 * the list widens it to everything.
 */

const ServicesRoute = SiteRoute.subset(["Services"]);
type Search = (typeof ServicesRoute.Type)["search"];

const servicesHref = (search: Search) => hrefOf(SiteRoute.Services({ search }));

/** How many services it lists: the table has every match, and elsewhere they share the list. */
const limits = { services: 12, everything: 5 } as const;

const row = (kind: Result["kind"], href: string, title: string, meta: string): Result => ({
  key: href,
  kind,
  title,
  meta,
  href,
  thumb: null,
  pills: [],
});

/** The table's filters as rows. Picking the applied one takes it off. */
const filterGroups = (
  search: Search,
  categories: ReadonlyArray<string>,
): ReadonlyArray<Suggestions> => {
  const filter = (title: string, isApplied: boolean, next: Search) =>
    row("action", servicesHref({ ...search, ...next }), title, isApplied ? "Remove filter" : "");
  return [
    {
      label: "Filter by provider",
      items: ServiceProvider.literals.map((provider) => {
        const isApplied = search.provider === provider;
        return filter(`Provider: ${providerLabels[provider]}`, isApplied, {
          provider: isApplied ? undefined : provider,
        });
      }),
    },
    {
      label: "Filter by category",
      items: categories.map((category) => {
        const isApplied = search.category === category;
        return filter(`Category: ${category}`, isApplied, {
          category: isApplied ? undefined : category,
        });
      }),
    },
  ];
};

const PaletteEvents = UiSchema.TaggedEnum({
  RequestedClose: {},
  Navigated: { href: Schema.String, isNewTab: Schema.Boolean },
});

const PaletteMessage = UiSchema.TaggedEnum({
  Opened: {},
  Typed: { query: Schema.String },
  Scoped: { isEverything: Schema.Boolean },
  RequestedClose: {},
  Navigated: { href: Schema.String, isNewTab: Schema.Boolean },
});

export const SitePalette = Html.component({
  name: "SitePalette",
  props: Schema.Struct({
    open: Schema.Boolean,
    /** The focused tab's catalog search, or null where another page has the focus. */
    services: Schema.NullOr(ServicesRoute),
    /** Pages and actions, searched as you type. */
    index: Schema.Array(Result),
    /** What an empty bar lists when it searches everything. */
    suggestions: Schema.Array(Suggestions),
  }),
  model: Schema.Struct({
    /** The Omnibar's text, trimmed. It owns the field and reports each change. */
    query: Schema.String,
    /** The catalog's scope was dropped. */
    isEverything: Schema.Boolean,
    /** Each new value puts the focus in the field. */
    focusRequest: Schema.Int,
  }),
  message: PaletteMessage,
  events: PaletteEvents,
  queries: {
    found: {
      query: SearchServices,
      args: ({ props, model }) => {
        const search = model.isEverything ? undefined : props.services?.search;
        return props.open && (search !== undefined || model.query !== "")
          ? { q: model.query, category: search?.category }
          : undefined;
      },
    },
  },
}).make({
  init: () => ({ query: "", isEverything: false, focusRequest: 1 }),
  onPropsChange: (props, previous) =>
    props.open && !previous.open ? PaletteMessage.Opened() : undefined,
  update: {
    Opened: ($) =>
      $.evolve({ query: "", isEverything: false, focusRequest: $.model.focusRequest + 1 }),
    Typed: ($, { query }) => $.evolve({ query }),
    Scoped: ($, { isEverything }) =>
      $.evolve({ isEverything, focusRequest: $.model.focusRequest + 1 }),
    RequestedClose: ($) => $.emit(PaletteEvents.RequestedClose()),
    Navigated: ($, navigation) => $.emit(PaletteEvents.Navigated(navigation)),
  },
  subscriptions: ({ props, model }) => [
    // Backspace has nothing to delete in an empty field, so there it drops the scope. The field
    // handles its own keys, so the document hears this one. A held key that just emptied the
    // field stops there.
    props.open &&
      props.services !== null &&
      !model.isEverything &&
      model.query === "" &&
      HtmlSubscription.onDocument("keydown", ({ key, repeat }) =>
        key === "Backspace" && !repeat ? PaletteMessage.Scoped({ isEverything: true }) : undefined,
      ),
  ],
  view: (h, model) => {
    const { open, services, index, suggestions } = h.props;
    const scope = model.isEverything ? undefined : services?.search;
    const found = Option.getOrUndefined(AsyncResult.value(h.queries.found));
    const matches: SourceResults = {
      source: "services",
      label: "Hyperscaler services",
      query: found?.q ?? "",
      items: (found?.services ?? [])
        .slice(0, scope === undefined ? limits.everything : limits.services)
        .map(({ id, name, title, category }) => ({
          ...row("record", servicesHref({ ...scope, q: name }), title, category),
          key: `service:${id}`,
        })),
    };
    const filters = scope === undefined ? [] : filterGroups(scope, found?.categories ?? []);
    const bar =
      scope === undefined
        ? {
            placeholder: "Search apps, tabs, services and commands",
            index,
            suggestions,
          }
        : {
            placeholder: "S3, serverless, kubernetes…",
            index: filters.flatMap(({ items }) => items),
            suggestions: filters,
            // Enter on typed text: the table shows every match, under the filters it has.
            ...(matches.items.length > 0 && { seeAll: "Show in the table" }),
            labels: {
              searchEverything: "Search hyperscaler services",
              pagesAndActions: "Filters",
              everything: "Table",
              seeAllFor: "Show “{text}” in the table",
              nothingFound:
                scope.category === undefined
                  ? "No service matches. Pick Everything to search the rest of the site."
                  : `No service in ${scope.category} matches. Pick Everything to search without the filter.`,
              globalKeys:
                "↑↓ move · Enter runs the highlighted row · Backspace when empty searches everything · Esc closes",
            } as const,
          };
    const segment = (label: string, isEverything: boolean) =>
      h.button
        .class("ui-segment")
        .attrs({
          type: "button",
          "aria-pressed": model.isEverything === isEverything ? "true" : "false",
        })
        .on("click", PaletteMessage.Scoped({ isEverything }))
        .children(label);
    return h.div.class("ui-palette").children(
      Dialog(h, {
        key: "palette",
        props: { open },
        onEmit: {
          RequestedOpen: () => undefined,
          RequestedClose: () => PaletteMessage.RequestedClose(),
          Settled: () => undefined,
        },
        view: (dialog) =>
          h.div.class("ui-palette").children(
            dialog.portal(h.div)?.children(
              dialog.backdrop(h.div)?.class("ui-palette-backdrop"),
              dialog
                .viewport(h.div)
                .class("ui-palette-viewport")
                .children(
                  dialog
                    .popup(h.div)
                    .class("ui-palette-popup")
                    .children(
                      dialog.title(h.h2).class("sr-only").children("Command palette"),
                      services !== null &&
                        h.div
                          .class("flex gap-1 pb-2")
                          .attrs({ role: "group", "aria-label": "Search in" })
                          .children(
                            segment("Hyperscaler services", false),
                            segment("Everything", true),
                          ),
                      Omnibar(h, {
                        key: "omnibar",
                        props: {
                          id: "palette",
                          page: null,
                          ...bar,
                          results: [matches],
                          searching: h.queries.found.waiting,
                          live: true,
                          big: true,
                          shortcut: false,
                          focusRequest: model.focusRequest,
                        },
                        onEmit: {
                          SearchedRecords: ({ query }) => PaletteMessage.Typed({ query }),
                          SearchedAll: ({ query, isNewTab }) =>
                            PaletteMessage.Navigated({
                              href: servicesHref({ ...scope, q: query.slice(0, 200) }),
                              isNewTab,
                            }),
                          Navigated: (navigation) => PaletteMessage.Navigated(navigation),
                          ChangedText: () => undefined,
                          SubmittedText: () => undefined,
                          RemovedFilter: () => undefined,
                          PickedCondition: () => undefined,
                        },
                      }),
                      h.p
                        .class("ui-palette-hint")
                        .children(Kbd(h, [isMac ? "⌘" : "Ctrl", "Enter"]), " opens in a new tab"),
                    ),
                ),
            ),
          ),
      }),
    );
  },
});

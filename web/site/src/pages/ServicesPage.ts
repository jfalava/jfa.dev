import { Ledger } from "@jfalava/ui-effect-ui/ledger";
import type { LedgerColumn } from "@jfalava/ui-effect-ui/ledger";
import { Omnibar } from "@jfalava/ui-effect-ui/omnibar";
import type { Condition, Filter } from "@jfalava/ui-effect-ui/omnibar";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { SiteRoute } from "../routes.ts";
import { sectionResults } from "../sections.ts";
import { ServiceProvider, UNAVAILABLE, providerLabels } from "../services/catalog.ts";
import type { ServiceMapping } from "../services/catalog.ts";
import {
  buildServiceSearchIndex,
  getProviderFromSearchQuery,
  searchServiceIndex,
} from "../services/search.ts";
import { categoryNames, services } from "../services/services.ts";

/**
 * The equivalent services on each provider, as one searchable table. The search lives in the
 * tab's route, so it survives a reload and Back, and a link opens on it.
 */

const ServicesRoute = SiteRoute.subset(["Services"]);
type Search = (typeof ServicesRoute.Type)["search"];

const searchIndex = buildServiceSearchIndex(services);
/** The catalog gives its rows no id, and their names repeat, so a row's place is its key. */
const rowIds = new Map(services.map((service, index) => [service, String(index)]));

const ServicesMessage = UiSchema.TaggedEnum({
  ChangedText: { text: Schema.String },
  PickedCondition: { key: Schema.String, value: Schema.String, text: Schema.String },
  RemovedFilter: { key: Schema.String },
  Navigated: { href: Schema.String, isNewTab: Schema.Boolean },
});
type ServicesMessage = typeof ServicesMessage.Type;

const ServicesEvents = UiSchema.TaggedEnum({
  Searched: { route: ServicesRoute },
  Navigated: { href: Schema.String, isNewTab: Schema.Boolean },
});

/** The search with its text changed; no text leaves the address. */
const searched = (search: Search, text: string) =>
  ServicesEvents.Searched({
    route: SiteRoute.Services({ search: { ...search, q: text.slice(0, 200) || undefined } }),
  });

const linkTo = (h: Html.H<ServicesMessage>, name: string, url: string | undefined) => {
  if (name === UNAVAILABLE) {
    return h.span.class("text-faint").children(UNAVAILABLE);
  }
  return url === undefined
    ? name
    : h.a.attrs({ href: url, target: "_blank", rel: "noopener noreferrer" }).children(name);
};

const columnsFor = (
  h: Html.H<ServicesMessage>,
  provider: ServiceProvider | undefined,
): ReadonlyArray<LedgerColumn<ServiceMapping, ServicesMessage>> => [
  {
    id: "category",
    heading: "Category",
    isRowHeader: true,
    className: "services-cell min-w-44 font-medium",
    cell: (service) => service.categoryName,
  },
  ...(provider === undefined ? ServiceProvider.literals : [provider]).map((each) => ({
    id: each,
    heading: providerLabels[each],
    className: `services-cell services-${each} min-w-36`,
    cell: (service: ServiceMapping) => linkTo(h, service[each], service[`${each}Url`]),
  })),
  {
    id: "description",
    heading: "Description",
    className: "services-cell min-w-60 text-muted-foreground",
    cell: (service) => service.description,
  },
];

export const ServicesPage = Html.component({
  name: "ServicesPage",
  props: Schema.Struct({
    route: ServicesRoute,
    /** Prefixes its element ids, so the page can show in several tabs at once. */
    scope: Schema.String,
    focusRequest: Schema.Finite,
  }),
  model: Schema.Struct({}),
  message: ServicesMessage,
  events: ServicesEvents,
}).make({
  init: () => ({}),
  update: {
    ChangedText: ($, { text }) => $.emit(searched($.props.route.search, text)),
    // Picking the applied condition again takes it off.
    PickedCondition: ($, { key, value, text }) => {
      const { search } = $.props.route;
      const next =
        key === "provider" && Schema.is(ServiceProvider)(value)
          ? { provider: search.provider === value ? undefined : value }
          : { category: search.category === value ? undefined : value };
      return $.emit(searched({ ...search, ...next }, text));
    },
    RemovedFilter: ($, { key }) => {
      const { search } = $.props.route;
      return $.emit(searched({ ...search, [key]: undefined }, search.q ?? ""));
    },
    Navigated: ($, navigation) => $.emit(ServicesEvents.Navigated(navigation)),
  },
  view: (h) => {
    const { q = "", provider, category } = h.props.route.search;
    const conditions: ReadonlyArray<Condition> = [
      {
        key: "provider",
        label: "Provider",
        options: ServiceProvider.literals.map((value) => ({
          value,
          label: providerLabels[value],
          selected: value === provider,
        })),
      },
      {
        key: "category",
        label: "Category",
        options: categoryNames.map((value) => ({
          value,
          label: value,
          selected: value === category,
        })),
      },
    ];
    const filters: ReadonlyArray<Filter> = [
      ...(provider === undefined ? [] : [{ key: "provider", label: providerLabels[provider] }]),
      ...(category === undefined ? [] : [{ key: "category", label: category }]),
    ];
    const found = searchServiceIndex(searchIndex, q);
    // One letter matches only a whole word, as in "Amazon Q". For the other letters the table
    // stays full, so it does not blink empty between the first key and the second.
    const isFirstLetter = q.trim().length === 1 && found.length === 0;
    const rows = (isFirstLetter ? searchServiceIndex(searchIndex, "") : found)
      .map(({ service }) => service)
      .filter((service) => category === undefined || service.categoryName === category);
    return h.div.class("flex h-full min-h-0 flex-col").children(
      h.div
        .class("flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-3 py-2")
        .children(
          h.h1.class("sr-only").children("Hyperscaler services"),
          Omnibar(h, {
            key: "search",
            props: {
              id: `${h.props.scope}-services`,
              placeholder: "Go to a section",
              page: {
                scope: "Services",
                placeholder: "S3, serverless, kubernetes…",
                text: q,
                filters,
                conditions,
                submits: false,
              },
              index: sectionResults,
              results: [],
              searching: false,
              records: false,
              big: false,
              // The shell answers /, and asks the focused tab's search to take the focus.
              shortcut: false,
              focusRequest: h.props.focusRequest,
            },
            onEmit: {
              ChangedText: ({ text }) => ServicesMessage.ChangedText({ text }),
              SubmittedText: ({ text }) => ServicesMessage.ChangedText({ text }),
              PickedCondition: (condition) => ServicesMessage.PickedCondition(condition),
              RemovedFilter: ({ key }) => ServicesMessage.RemovedFilter({ key }),
              Navigated: (navigation) => ServicesMessage.Navigated(navigation),
              SearchedRecords: () => undefined,
              SearchedAll: () => undefined,
            },
          }),
          h.p
            .attr("role", "status")
            .class(
              "basis-full text-xs text-muted-foreground tabular-nums @2xl:ml-auto @2xl:basis-auto",
            )
            .children(`${rows.length} ${rows.length === 1 ? "service" : "services"}`),
        ),
      Ledger<ServiceMapping, ServicesMessage, string>(h, {
        label: "Equivalent services by provider",
        columns: columnsFor(h, provider ?? getProviderFromSearchQuery(q)),
        rows,
        rowId: (service) => rowIds.get(service) ?? service.description,
        empty: "No service matches this search.",
        className: "services-table min-h-0 flex-1 overflow-auto",
      }),
    );
  },
});

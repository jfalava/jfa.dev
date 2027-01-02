import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import { Icon } from "@jfalava/ui-effect-ui/icon";
import { Ledger } from "@jfalava/ui-effect-ui/ledger";
import type { LedgerColumn } from "@jfalava/ui-effect-ui/ledger";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { SiteFooter } from "../Footer.ts";
import { SiteRoute, hrefOf } from "../routes.ts";
import { ServiceProvider, UNAVAILABLE, providerLabels } from "../services/catalog.ts";
import type { ServiceMapping } from "../services/catalog.ts";
import { getProviderFromSearchQuery } from "../services/search.ts";
import { findServices, rowIdOf } from "../services/services.ts";

/**
 * The equivalent services on each provider, as one table. The command palette searches and
 * filters it through the tab's route, so a search survives a reload and Back, and a link opens
 * on it.
 */

const ServicesRoute = SiteRoute.subset(["Services"]);

/** What the page tells the shell, which keeps the order for every tab. */
const ServicesMessage = UiSchema.TaggedEnum({
  MovedProvider: { order: Schema.Array(ServiceProvider) },
});
type ServicesMessage = typeof ServicesMessage.Type;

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
  providers: ReadonlyArray<ServiceProvider>,
): ReadonlyArray<LedgerColumn<ServiceMapping, ServicesMessage>> => [
  {
    id: "category",
    heading: "Category",
    isRowHeader: true,
    isPinned: true,
    className: "services-cell min-w-44 font-medium",
    cell: (service) => service.categoryName,
  },
  ...providers.map((each) => ({
    id: each,
    heading: providerLabels[each],
    className: `services-cell services-${each} min-w-36`,
    cell: (service: ServiceMapping) => linkTo(h, service[each], service[`${each}Url`]),
  })),
  {
    id: "description",
    heading: "Description",
    isPinned: true,
    className: "services-cell min-w-60 text-muted-foreground",
    cell: (service) => service.description,
  },
];

export const ServicesPage = Html.component({
  name: "ServicesPage",
  props: Schema.Struct({
    route: ServicesRoute,
    providerOrder: Schema.Array(ServiceProvider),
  }),
  model: Schema.Struct({}),
  message: ServicesMessage,
  events: ServicesMessage,
}).make({
  init: () => ({}),
  update: {
    MovedProvider: ($, moved) => $.emit(ServicesMessage.MovedProvider(moved)),
  },
  view: (h) => {
    const { route, providerOrder } = h.props;
    const { search } = route;
    const { q = "", provider, category } = search;
    const rows = findServices(q, category);
    /** With one provider's column shown, there is nothing to reorder. */
    const only = provider ?? getProviderFromSearchQuery(q);
    /** What narrows the table, as a link to the table without it. */
    const chip = (key: keyof typeof search, label: string) =>
      h.a
        .key(key)
        .class("ui-omnibar-chip services-chip")
        .attrs({
          href: hrefOf(SiteRoute.Services({ search: { ...search, [key]: undefined } })),
          "aria-label": `Remove ${label}`,
        })
        .children(label, Icon(h, Cancel01Icon, "ui-icon-sm"));
    return h.div.class("flex h-full min-h-0 flex-col").children(
      h.div
        .class("flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-3 py-2")
        .children(
          h.h1.class("sr-only").children("Hyperscaler services"),
          h.p
            .attr("role", "status")
            .class("text-xs leading-7 text-muted-foreground tabular-nums")
            .children(`${rows.length} ${rows.length === 1 ? "service" : "services"}`),
          q !== "" && chip("q", `“${q}”`),
          provider !== undefined && chip("provider", providerLabels[provider]),
          category !== undefined && chip("category", category),
        ),
      h.div.class("site-scroll").children(
        Ledger<ServiceMapping, ServicesMessage, string>(h, {
          label: "Equivalent services by provider",
          columns: columnsFor(h, only === undefined ? providerOrder : [only]),
          onReorderColumns:
            only === undefined
              ? (from, to) => {
                  // Category's column comes before the providers'.
                  const order = [...providerOrder];
                  order.splice(to - 1, 0, ...order.splice(from - 1, 1));
                  return ServicesMessage.MovedProvider({ order });
                }
              : undefined,
          rows,
          rowId: rowIdOf,
          empty: "No service matches this search.",
          className: "services-table",
        }),
        SiteFooter(h),
      ),
    );
  },
});

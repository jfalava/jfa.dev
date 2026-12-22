import { listItemHistoryPageSchema } from "@jfa.dev/common/lists";
import type { ListItemHistoryPage } from "@jfa.dev/common/lists";
import { Ledger } from "@jfalava/ui-effect-ui/ledger";
import type { LedgerColumn } from "@jfalava/ui-effect-ui/ledger";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ReadHistory } from "../../keweke/commands.ts";
import { buildHistoryTableRows, formatRelativeTime } from "../../keweke/rules/item-history.ts";
import type { HistoryTableRow } from "../../keweke/rules/item-history.ts";
import { texts } from "../../keweke/text/index.ts";
import type { Text } from "../../keweke/text/index.ts";
import { Locale } from "../../keweke/text/locale.ts";

/** The recorded changes of an item in a published list, the newest first, a page at a time. */

const Events = Schema.toType(listItemHistoryPageSchema.fields.events);

const HistoryMessage = UiSchema.TaggedEnum({
  Read: { page: Schema.toType(listItemHistoryPageSchema) },
  FailedRead: {},
  ClickedOlder: {},
});
type HistoryMessage = typeof HistoryMessage.Type;

const read = (list: string, item: string, before: number | null) =>
  ReadHistory.make({ list, item, before }).pipe(
    Command.match({
      onSuccess: (page: ListItemHistoryPage) => HistoryMessage.Read({ page }),
      onFailure: () => HistoryMessage.FailedRead(),
    }),
  );

const isStatus = (value: string, t: Text): value is keyof Text["historyStatus"] =>
  value in t.historyStatus;

const columnsFor = (
  t: Text,
  locale: string,
): ReadonlyArray<LedgerColumn<HistoryTableRow, HistoryMessage>> => {
  /** A status is one of Keweke's words; anything else is what someone typed. */
  const wordOf = (value: string, { valueKind }: HistoryTableRow) =>
    valueKind === "status" && isStatus(value, t) ? t.historyStatus[value] : value;
  return [
    {
      id: "field",
      heading: t.history.field,
      isRowHeader: true,
      className: "font-medium",
      cell: ({ field }) => t.historyField[field],
    },
    {
      id: "before",
      heading: t.history.before,
      className: "max-w-48 break-words text-muted-foreground",
      cell: (row) => wordOf(row.before, row),
    },
    {
      id: "after",
      heading: t.history.after,
      className: "max-w-48 break-words",
      cell: (row) => wordOf(row.after, row),
    },
    {
      id: "updated",
      heading: t.history.updated,
      className: "text-muted-foreground",
      cell: ({ actorName, appliedAt, revision }) =>
        `${actorName ?? t.item.someone} · ${t.history.revision({
          relativeTime: formatRelativeTime(appliedAt, { justNow: t.history.justNow, locale }),
          revision,
        })}`,
    },
  ];
};

export const HistoryPanel = Html.component({
  name: "KewekeHistory",
  props: Schema.Struct({ list: Schema.String, item: Schema.String, locale: Locale }),
  model: Schema.Struct({
    events: Events,
    /** The revision that older changes come before, or `null` when these are all. */
    older: Schema.NullOr(Schema.Int),
    state: Schema.Literals(["loading", "read", "failed"]),
  }),
  message: HistoryMessage,
}).make({
  init: ($) =>
    $.set({ events: [], older: null, state: "loading" }).run(
      read($.props.list, $.props.item, null),
    ),
  update: {
    Read: ($, { page }) =>
      $.set({
        events: [...$.model.events, ...page.events],
        older: page.nextCursor,
        state: "read",
      }),
    FailedRead: ($) => $.evolve({ state: "failed" }),
    ClickedOlder: ($) =>
      $.evolve({ state: "loading" }).run(read($.props.list, $.props.item, $.model.older)),
  },
  view: (h, { events, older, state }) => {
    const t = texts[h.props.locale];
    if (events.length === 0) {
      return h.p
        .class("keweke-history-note")
        .attr("role", "status")
        .children(
          { loading: t.history.loading, read: t.history.none, failed: t.history.unavailable }[
            state
          ],
        );
    }
    return h.div.class("grid gap-3").children(
      Ledger<HistoryTableRow, HistoryMessage, string>(h, {
        label: t.item.history,
        columns: columnsFor(t, h.props.locale),
        rows: buildHistoryTableRows(events),
        rowId: ({ id }) => id,
        empty: t.history.none,
        className: "keweke-history",
      }),
      state === "failed" &&
        h.p.class("keweke-problem").attr("role", "alert").children(t.history.failedOlder),
      older === null
        ? h.p.class("keweke-history-note").children(t.history.beginning)
        : h.button
            .class("ui-button justify-self-center")
            .attr("type", "button")
            .disabled(state === "loading")
            .on("click", HistoryMessage.ClickedOlder())
            .children(state === "loading" ? t.history.loading : t.history.older),
    );
  },
});

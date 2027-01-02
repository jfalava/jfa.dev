import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
import UserIcon from "@hugeicons/core-free-icons/UserIcon";
import * as Hotkeys from "@jfalava/ui-effect-ui/hotkeys";
import { Icon } from "@jfalava/ui-effect-ui/icon";
import { Ledger } from "@jfalava/ui-effect-ui/ledger";
import type { LedgerColumn } from "@jfalava/ui-effect-ui/ledger";
import { Schema, Stream } from "effect";
import { Command, Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { SiteFooter } from "../Footer.ts";
import {
  CreateList,
  RemoveList,
  SyncLists,
  listsLayer,
  watchLists,
  watchPerson,
} from "../keweke/commands.ts";
import { Person, SavedList, addressOf } from "../keweke/model.ts";
import { isListAddress, normalizeListAddress } from "../keweke/rules/list-id.ts";
import { buildListSearchIndex, searchListIndex } from "../keweke/rules/list-search.ts";
import { texts } from "../keweke/text/index.ts";
import type { Text } from "../keweke/text/index.ts";
import { Locale } from "../keweke/text/locale.ts";
import { SiteRoute, hrefOf } from "../routes.ts";

import { iconButton } from "./canvas/controls.ts";
import { actionsView, avatar, dialogView, notice } from "./keweke/parts.ts";

/** Keweke's shopping lists in this browser: open, find, add or delete one. */

const ListsMessage = UiSchema.TaggedEnum({
  /** `null` when the browser's storage is blocked. */
  ReadLists: { lists: Schema.NullOr(Schema.Array(SavedList)) },
  ReadPerson: { person: Schema.NullOr(Person) },
  PassedMinute: {},
  Searched: { text: Schema.String },
  SubmittedSearch: {},
  ClickedNew: {},
  /** Opens a list by its address. */
  Opened: { address: Schema.String },
  PressedNumber: { index: Schema.Int },
  ClickedDelete: { list: SavedList },
  CanceledDelete: {},
  ConfirmedDelete: {},
  Failed: { title: Schema.String },
});
type ListsMessage = typeof ListsMessage.Type;

const ListsEvents = UiSchema.TaggedEnum({
  Navigated: { href: Schema.String, isNewTab: Schema.Boolean },
});

type H = Html.H<ListsMessage>;

const listHref = (address: string) =>
  hrefOf(SiteRoute.KewekeList({ params: { address }, search: {} }));

/** The lists whose title or alias matches, the best match first. */
const search = (lists: ReadonlyArray<SavedList>, text: string): ReadonlyArray<SavedList> => {
  if (text.trim() === "") {
    return lists;
  }
  const byId = new Map(lists.map((list) => [list.id, list]));
  const index = buildListSearchIndex(
    lists.map(({ id, snapshot: { alias, title, updatedAt } }) => ({ id, alias, title, updatedAt })),
  );
  return searchListIndex(index, text).flatMap(({ list }) => byId.get(list.id) ?? []);
};

/** Each opens the list in its place. */
const numberChords = [
  "Mod+Shift+1",
  "Mod+Shift+2",
  "Mod+Shift+3",
  "Mod+Shift+4",
  "Mod+Shift+5",
  "Mod+Shift+6",
  "Mod+Shift+7",
  "Mod+Shift+8",
  "Mod+Shift+9",
] as const;
const newChord = "Mod+E";

const columnsFor = (
  h: H,
  t: Text,
  lists: ReadonlyArray<SavedList>,
): ReadonlyArray<LedgerColumn<SavedList, ListsMessage>> => [
  {
    id: "list",
    heading: t.common.list,
    isRowHeader: true,
    className: "w-full max-w-0 truncate font-medium",
    cell: (list) => h.a.attr("href", listHref(addressOf(list))).children(list.snapshot.title),
  },
  {
    id: "progress",
    heading: t.lists.progress,
    className: "whitespace-nowrap text-muted-foreground tabular-nums @max-xl:hidden",
    cell: ({ snapshot: { items } }) =>
      `${t.common.items(items.length)} · ${t.common.done(items.filter(({ checked }) => checked).length)}`,
  },
  {
    id: "place",
    heading: t.lists.place,
    className: "whitespace-nowrap text-muted-foreground @max-md:hidden",
    cell: ({ role }) => (role === "local" ? t.common.local : t.common.remote),
  },
  {
    id: "actions",
    heading: t.common.actions,
    isHeadingHidden: true,
    cell: (list) => {
      const chord = numberChords[lists.indexOf(list)];
      const { title } = list.snapshot;
      return h.div
        .class("flex items-center justify-end gap-2")
        .children(
          chord !== undefined &&
            h.span.class("@max-3xl:hidden").children(Hotkeys.ShortcutHint(h, chord)),
          iconButton(
            h,
            list.role === "collaborator" ? t.lists.forgetNamed(title) : t.lists.deleteNamed(title),
            Delete02Icon,
            ListsMessage.ClickedDelete({ list }),
          ),
        );
    },
  },
];

const aboutDelete = (t: Text, { role }: SavedList) =>
  ({
    local: t.lists.aboutDeleteLocal,
    owner: t.lists.aboutDeleteRemote,
    collaborator: t.lists.aboutForget,
  })[role];

const confirmView = (h: H, t: Text, list: SavedList | null) => {
  const isForgotten = list?.role === "collaborator";
  const title = list?.snapshot.title ?? "";
  return dialogView(h, {
    key: "delete",
    isOpen: list !== null,
    title: isForgotten ? t.lists.forgetNamed(title) : t.lists.deleteNamed(title),
    onClose: ListsMessage.CanceledDelete(),
    children: [
      h.p.children(list === null ? "" : aboutDelete(t, list)),
      actionsView(
        h,
        { label: t.common.keep, message: ListsMessage.CanceledDelete() },
        {
          label: isForgotten ? t.lists.forget : t.common.delete,
          message: ListsMessage.ConfirmedDelete(),
          variant: "destructive",
        },
      ),
    ],
  });
};

export const KewekeListsPage = Html.component({
  name: "KewekeListsPage",
  props: Schema.Struct({
    scope: Schema.String,
    locale: Locale,
    isShown: Schema.Boolean,
    isFocused: Schema.Boolean,
  }),
  model: Schema.Struct({
    /** Absent until they are read, since an `undefined` reaches the browser as `null`. */
    lists: Schema.optionalKey(Schema.NullOr(Schema.Array(SavedList))),
    person: Schema.NullOr(Person),
    search: Schema.String,
    deleting: Schema.NullOr(SavedList),
  }),
  message: ListsMessage,
  events: ListsEvents,
})
  .make({
    init: () => ({ person: null, search: "", deleting: null }),
    update: {
      ReadLists: ($, { lists }) => $.evolve({ lists }),
      ReadPerson: ($, { person }) => $.evolve({ person }),
      PassedMinute: ($) => $.run(SyncLists.make({}).pipe(Command.asNoop)),
      Searched: ($, { text }) => $.evolve({ search: text }),
      SubmittedSearch: ($) => {
        const text = $.model.search;
        if (text.trim() === "") {
          return $.model;
        }
        // An address opens a list this browser may not have yet.
        if (isListAddress(text)) {
          return $.emit(
            ListsEvents.Navigated({ href: listHref(normalizeListAddress(text)), isNewTab: false }),
          );
        }
        const [first] = search($.model.lists ?? [], text);
        return first === undefined
          ? $.send(ToastProvider, notice(texts[$.props.locale].lists.invalidAddress, true))
          : $.emit(ListsEvents.Navigated({ href: listHref(addressOf(first)), isNewTab: false }));
      },
      ClickedNew: ($) =>
        $.run(
          CreateList.make({}).pipe(
            Command.match({
              onSuccess: (address) => ListsMessage.Opened({ address }),
              onFailure: () =>
                ListsMessage.Failed({ title: texts[$.props.locale].lists.failedCreate }),
            }),
          ),
        ),
      Opened: ($, { address }) =>
        $.emit(ListsEvents.Navigated({ href: listHref(address), isNewTab: false })),
      PressedNumber: ($, { index }) => {
        const list = $.model.lists?.[index];
        return list === undefined
          ? $.model
          : $.emit(ListsEvents.Navigated({ href: listHref(addressOf(list)), isNewTab: false }));
      },
      ClickedDelete: ($, { list }) => $.evolve({ deleting: list }),
      CanceledDelete: ($) => $.evolve({ deleting: null }),
      ConfirmedDelete: ($) => {
        const { deleting } = $.model;
        const { failedDelete, failedRemove } = texts[$.props.locale].lists;
        return deleting === null
          ? $.model
          : $.evolve({ deleting: null }).run(
              RemoveList.make({ id: deleting.id }).pipe(
                Command.match({
                  onSuccess: () => Component.noop,
                  onFailure: () =>
                    ListsMessage.Failed({
                      title: deleting.role === "local" ? failedDelete : failedRemove,
                    }),
                }),
              ),
            );
      },
      Failed: ($, { title }) => $.send(ToastProvider, notice(title, true)),
    },
    subscriptions: ({ props, model }) => [
      Subscription.make(
        "lists",
        watchLists.pipe(Stream.map((lists) => ListsMessage.ReadLists({ lists: lists ?? null }))),
      ),
      Subscription.make(
        "person",
        watchPerson.pipe(Stream.map((person) => ListsMessage.ReadPerson({ person }))),
      ),
      props.isShown &&
        Subscription.make(
          "sync",
          Stream.tick("1 minute").pipe(Stream.map(() => ListsMessage.PassedMinute())),
        ),
      props.isFocused &&
        model.deleting === null &&
        Subscription.make(
          "shortcuts",
          Hotkeys.stream<ListsMessage>({
            bindings: [
              {
                keys: newChord,
                whileTyping: "Allow",
                mapEvent: () => ListsMessage.ClickedNew(),
              },
              ...numberChords.map((keys, index) => ({
                keys,
                whileTyping: "Allow" as const,
                mapEvent: () => ListsMessage.PressedNumber({ index }),
              })),
            ],
          }),
        ),
    ],
    view: (h, { lists, person, search: text, deleting }) => {
      const t = texts[h.props.locale];
      const searchId = `${h.props.scope}-search`;
      const all = lists ?? [];
      return h.div
        .class("flex h-full min-h-0 flex-col")
        .attr("lang", h.props.locale)
        .children(
          h.header
            .class("flex flex-wrap items-center gap-2 border-b border-border px-3 py-2")
            .children(
              h.h1.class("sr-only").children(`KEWEKE: ${t.lists.title}`),
              h.button
                .class("ui-button")
                .attrs({ type: "button", "data-variant": "primary" })
                .on("click", ListsMessage.ClickedNew())
                .children(t.lists.create),
              h.input
                .class("keweke-search")
                .attrs({
                  id: searchId,
                  type: "search",
                  placeholder: t.lists.search,
                  "aria-label": t.lists.search,
                  autocomplete: "off",
                })
                .value(text)
                .on("input", ({ value }) => ListsMessage.Searched({ text: value }))
                .on("keydown", ({ key, composing }) =>
                  key === "Enter" && !composing ? ListsMessage.SubmittedSearch() : undefined,
                ),
              h.a
                .class("ui-button ml-auto")
                .attr("href", hrefOf(SiteRoute.KewekeUser()))
                .children(
                  person === null || person.username === null
                    ? Icon(h, UserIcon, "ui-icon-sm")
                    : avatar(h, { id: person.userId, username: person.username }, 20),
                  person?.username ?? t.lists.user,
                ),
            ),
          h.div.class("site-scroll").children(
            Ledger<SavedList, ListsMessage, string>(h, {
              label: t.lists.title,
              columns: columnsFor(h, t, all),
              rows: search(all, text),
              rowId: (list) => list.id,
              empty:
                lists === undefined
                  ? t.lists.loading
                  : lists === null
                    ? t.lists.blocked
                    : lists.length === 0
                      ? t.lists.none
                      : t.lists.noMatch,
              className: "canvas-list",
            }),
            SiteFooter(h),
          ),
          confirmView(h, t, deleting),
        );
    },
  })
  .pipe(Component.provide(listsLayer));

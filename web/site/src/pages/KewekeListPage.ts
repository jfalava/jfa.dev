import CloudUploadIcon from "@hugeicons/core-free-icons/CloudUploadIcon";
import GridTableIcon from "@hugeicons/core-free-icons/GridTableIcon";
import HelpCircleIcon from "@hugeicons/core-free-icons/HelpCircleIcon";
import Link01Icon from "@hugeicons/core-free-icons/Link01Icon";
import RefreshIcon from "@hugeicons/core-free-icons/RefreshIcon";
import type { ListCommand, ListItem } from "@jfa.dev/common/lists";
import * as Hotkeys from "@jfalava/ui-effect-ui/hotkeys";
import { Schema, Stream } from "effect";
import { Command, Component, Mount, Subscription, UiSchema } from "effect/ui";
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { SiteFooter } from "../Footer.ts";
import {
  AddItem,
  ChangeList,
  CopyLink,
  NameList,
  OpenList,
  PublishList,
  Reconnect,
  listsLayer,
  watchList,
  watchLive,
  watchPerson,
} from "../keweke/commands.ts";
import { addressOf, usernameOf } from "../keweke/model.ts";
import type { ChangeResult, SavedList } from "../keweke/model.ts";
import {
  buildInventoryIndex,
  inventoryMatchSummary,
  matchInventoryName,
} from "../keweke/rules/inventory-match.ts";
import { validateItemDraft } from "../keweke/rules/item-draft.ts";
import type { ItemDraft } from "../keweke/rules/item-draft.ts";
import { isListAddress } from "../keweke/rules/list-id.ts";
import {
  SPREADSHEET_FIELDS,
  areItemDraftsEqual,
  itemToEditDraft,
  moveSpreadsheetLocation,
} from "../keweke/rules/spreadsheet.ts";
import { texts } from "../keweke/text/index.ts";
import type { Text } from "../keweke/text/index.ts";
import { Locale } from "../keweke/text/locale.ts";
import { SiteRoute, hrefOf } from "../routes.ts";

import { DraftField, iconButton } from "./canvas/controls.ts";
import {
  duplicateDialog,
  helpDialog,
  historyDialog,
  itemDialog,
  publishDialog,
  purgeDialog,
} from "./keweke/dialogs.ts";
import { addButton, deletedView, itemsView } from "./keweke/items.ts";
import {
  Change,
  ListMessage,
  ListModel,
  NEW_ROW,
  SearchInput,
  cellAt,
  chords,
  countOf,
  draftOf,
  emptyDraft,
  fieldsOf,
  itemOf,
  shownItems,
} from "./keweke/list-model.ts";
import type { Cell, Context, Draft, H, ItemField } from "./keweke/list-model.ts";
import { backLink, labeled, notice } from "./keweke/parts.ts";
import { Measure } from "./measure.ts";

/** One of Keweke's shopping lists: the items to buy, and the inventory of those already bought. */

/** The narrowest pane that holds the whole table. */
const MIN_WIDE = 768;

const ListEvents = UiSchema.TaggedEnum({
  /** The page moved to another route: the list was named, or it is gone. */
  Rewrote: { route: SiteRoute },
});

const listsRoute = SiteRoute.KewekeLists();

const routeTo = (address: string, isInventory: boolean) =>
  SiteRoute.KewekeList({
    params: { address },
    search: isInventory ? { tab: "inventory" } : {},
  });

// WORK

const change = (id: string, what: Change, command: ListCommand, isSettling = false) =>
  ChangeList.make({ id, command, isSettling }).pipe(
    Command.match({
      onSuccess: ({ status, list }) => ListMessage.Changed({ change: what, status, list }),
      onFailure: () => ListMessage.FailedChange({ change: what }),
    }),
  );

/** The fields as the server takes them. */
const trimmed = ({ name, quantity, unit, amount, category }: ItemDraft) => ({
  name: name.trim(),
  quantity: Number(quantity),
  unit: unit.trim(),
  amount: amount.trim(),
  category: category.trim(),
});

const add = (id: string, fields: ItemDraft) => {
  const item = trimmed(fields);
  const what = Change.Added({ name: item.name });
  return AddItem.make({ id, item }).pipe(
    Command.match({
      onSuccess: ({ status, list }) => ListMessage.Changed({ change: what, status, list }),
      onFailure: () => ListMessage.FailedChange({ change: what }),
    }),
  );
};

/** Puts the focus on a field, with its text selected. */
const focusCell = (scope: string, { row, field }: Cell) => [
  HtmlCommand.focus(cellAt(scope, row, field), () => Component.noop),
  HtmlCommand.select(cellAt(scope, row, field), () => Component.noop),
];

const without = <A>(record: Readonly<Record<string, A>>, key: string): Record<string, A> =>
  Object.fromEntries(Object.entries(record).filter(([each]) => each !== key));

const firstProblem = (fields: ItemDraft, isInventory: boolean): ItemField | undefined => {
  const problems = validateItemDraft(fields, { allowZeroQuantity: isInventory });
  return SPREADSHEET_FIELDS.find((field) => problems[field] !== undefined);
};

/** Saves what is typed in a row. One that says what the item says already is only closed. */
const saveRow = (model: ListModel, row: string) => {
  const draft = model.drafts[row];
  const item = itemOf(model, row);
  if (draft === undefined || item === undefined || model.id === null || draft.isSaving) {
    return { drafts: model.drafts, commands: [], problem: undefined };
  }
  if (areItemDraftsEqual(draft.fields, itemToEditDraft(item))) {
    return { drafts: without(model.drafts, row), commands: [], problem: undefined };
  }
  const problem = firstProblem(draft.fields, item.checked);
  if (problem !== undefined) {
    return {
      drafts: { ...model.drafts, [row]: { ...draft, isTried: true } },
      commands: [],
      problem,
    };
  }
  const changes = trimmed(draft.fields);
  return {
    drafts: { ...model.drafts, [row]: { ...draft, isSaving: true } },
    commands: [
      change(
        model.id,
        Change.Edited({
          id: row,
          name: changes.name,
          isOut: item.checked && changes.quantity === 0,
        }),
        { type: "update-item", itemId: row, changes },
      ),
    ],
    problem: undefined,
  };
};

// WHAT A CHANGE LEAVES

/** The answered request's own mark, taken off: its draft, its check or its count. */
const settled = (
  model: ListModel,
  what: Change,
  isOk: boolean,
  list: SavedList | null,
): Partial<ListModel> => {
  const answered = (draft: Draft): Draft => ({ ...draft, isSaving: false });
  switch (what._tag) {
    case "Added":
      return {
        newItem: isOk && model.newItem.isSaving ? emptyDraft : answered(model.newItem),
        isAddOpen: model.isAddOpen && (!isOk || model.isKeepAdding),
      };
    case "Edited": {
      const draft = model.drafts[what.id];
      return draft === undefined
        ? {}
        : {
            drafts:
              isOk && draft.isSaving
                ? without(model.drafts, what.id)
                : { ...model.drafts, [what.id]: answered(draft) },
          };
    }
    case "Counted": {
      const quantity = list?.snapshot.items.find(({ id }) => id === what.id)?.quantity;
      // A later tap is still on its way.
      return isOk && quantity !== undefined && quantity !== model.counts[what.id]
        ? {}
        : { counts: without(model.counts, what.id) };
    }
    case "Checked":
      return {
        checks: without(model.checks, what.id),
        uncheckable: isOk ? model.uncheckable : [...model.uncheckable, what.id],
      };
    default:
      return {};
  }
};

/** What to say once a change is made. */
const saidOf = (t: Text, what: Change): string | undefined =>
  Change.match(what, {
    Added: ({ name }) => t.item.added(name),
    Edited: ({ name, isOut }) => (isOut ? t.item.ranOut(name) : undefined),
    Counted: ({ name, isOut }) => (isOut ? t.item.ranOut(name) : undefined),
    Checked: ({ name, isChecked }) => (isChecked ? t.item.purchased(name) : t.item.restored(name)),
    Removed: ({ name }) => t.item.deleted(name),
    Restored: ({ name, isChecked }) =>
      isChecked ? t.item.restoredToInventory(name) : t.item.restored(name),
    Purged: ({ name }) => t.item.purged(name),
    Retitled: () => undefined,
  });

const refusalOf = (t: Text, status: Exclude<ChangeResult, "ok">, isRemote: boolean): string =>
  ({
    conflict: t.list.conflict,
    missing: t.list.gone,
    unauthorized: isRemote ? t.list.unauthorized : t.list.aboutConnect,
  })[status];

/** The list as it is now. What was typed in an item that is gone goes with it. */
const withList = (model: ListModel, list: SavedList): Partial<ListModel> => {
  const ids = new Set(list.snapshot.items.map(({ id }) => id));
  return {
    list,
    state: "open",
    drafts: Object.fromEntries(Object.entries(model.drafts).filter(([id]) => ids.has(id))),
  };
};

// VIEW

const viewsView = (h: H, t: Text, address: string, { model, isInventory }: Context) => {
  const items = model.list?.snapshot.items ?? [];
  const bought = items.filter(({ checked }) => checked).length;
  const link = (label: string, count: number, about: string, isOn: boolean, toInventory: boolean) =>
    h.a
      .class("ui-segment")
      .attrs({
        href: hrefOf(routeTo(address, toInventory)),
        "aria-current": isOn ? "page" : undefined,
        title: about,
      })
      .children(label, h.span.class("ml-1.5 tabular-nums opacity-70").children(String(count)));
  const open = items.length - bought;
  return h.nav
    .class("site-segments keweke-views")
    .attr("aria-label", t.list.views)
    .children(
      link(t.common.list, open, t.list.toBuy(open), !isInventory, false),
      link(t.common.inventory, bought, t.list.purchased(bought), isInventory, true),
    );
};

const headView = (h: H, t: Text, address: string, context: Context, list: SavedList) => {
  const { scope, model, isInventory } = context;
  const hinted = (label: string, chord: Hotkeys.HotkeyChord) =>
    `${label} (${Hotkeys.labelOf(chord)})`;
  return h.header.class("keweke-head").children(
    h.div.class("keweke-head-row").children(
      backLink(h, t.lists.title),
      h.h1.class("sr-only").children(list.snapshot.title),
      DraftField(h, {
        key: "title",
        props: {
          id: `${scope}-title`,
          value: list.snapshot.title,
          label: t.list.title,
          className: "canvas-name",
        },
        onEmit: {
          Committed: ({ text }) => ListMessage.Retitled({ title: text }),
          Canceled: () => undefined,
        },
      }),
      model.live === "dropped" &&
        list.role !== "local" &&
        iconButton(h, t.list.reconnect, RefreshIcon, ListMessage.ClickedReconnect()),
      model.isWide &&
        iconButton(
          h,
          hinted(model.isSheet ? t.list.exitSpreadsheet : t.list.spreadsheet, chords.sheet),
          GridTableIcon,
          ListMessage.ToggledSheet(),
          { isPressed: model.isSheet },
        ),
      iconButton(h, t.list.help, HelpCircleIcon, ListMessage.OpenedHelp()),
      list.role === "local"
        ? labeled(h, CloudUploadIcon, t.list.publish, ListMessage.PressedPublish())
        : iconButton(h, t.list.copyLink, Link01Icon, ListMessage.ClickedCopy()),
    ),
    h.div.class("keweke-head-row").children(
      viewsView(h, t, address, context),
      h.input
        .ref(SearchInput.at(scope))
        .class("keweke-search")
        .attrs({
          type: "search",
          placeholder: t.list.search,
          "aria-label": t.list.search,
          autocomplete: "off",
        })
        .value(model.search)
        .on("input", ({ value }) => ListMessage.Searched({ text: value })),
      !model.isWide && !isInventory && addButton(h, t),
    ),
  );
};

/** What this browser needs before the list can do everything. */
const bannerView = (h: H, t: Text, { person }: ListModel, { role }: SavedList) => {
  const words =
    person === undefined
      ? undefined
      : role !== "local" && person?.isRemote !== true
        ? { title: t.list.connect, about: t.list.aboutConnect, action: t.list.pair }
        : role === "local" && (person === null || person.username === null)
          ? { title: t.list.ready, about: t.list.aboutReady, action: t.publish.name }
          : undefined;
  return (
    words !== undefined &&
    h.section
      .class("keweke-banner")
      .children(
        h.div
          .class("min-w-0 flex-1")
          .children(h.h2.children(words.title), h.p.children(words.about)),
        h.a.class("ui-button").attr("href", hrefOf(SiteRoute.KewekeUser())).children(words.action),
      )
  );
};

const noticeView = (h: H, t: Text, title: string, detail: string) =>
  h.div
    .class("flex h-full min-h-0 flex-col")
    .children(
      h.div
        .class("canvas-notice min-h-0 flex-1")
        .children(
          h.h1.children(title),
          detail !== "" && h.p.children(detail),
          h.a.class("ui-button").attr("href", hrefOf(listsRoute)).children(t.lists.title),
        ),
      SiteFooter(h),
    );

const isInDialog = (model: ListModel) =>
  model.duplicate !== null ||
  model.purging !== null ||
  model.history !== null ||
  model.publishing !== null ||
  model.isHelpOpen ||
  (!model.isWide && (model.isAddOpen || Object.keys(model.drafts).length > 0));

export const KewekeListPage = Html.component({
  name: "KewekeListPage",
  props: Schema.Struct({
    /** Prefixes its element ids, so a list can show in several tabs at once. */
    scope: Schema.String,
    address: Schema.String,
    isInventory: Schema.Boolean,
    locale: Locale,
    /** Whether the shortcuts are this tab's. */
    isFocused: Schema.Boolean,
  }),
  model: ListModel,
  message: ListMessage,
  events: ListEvents,
})
  .make({
    init: ($) => {
      const { address } = $.props;
      const isAddress = isListAddress(address);
      const model = $.set({
        state: isAddress ? "loading" : "missing",
        id: null,
        list: null,
        live: "connecting",
        isWide: true,
        search: "",
        drafts: {},
        newItem: emptyDraft,
        checks: {},
        counts: {},
        uncheckable: [],
        isSheet: false,
        cell: null,
        isAddOpen: false,
        isKeepAdding: false,
        duplicate: null,
        purging: null,
        history: null,
        publishing: null,
        isHelpOpen: false,
      });
      return isAddress
        ? model.run(
            OpenList.make({ address }).pipe(
              Command.match({
                onSuccess: (id) => ListMessage.Found({ id }),
                onFailure: () => ListMessage.FailedOpen(),
              }),
            ),
          )
        : model;
    },
    update: {
      Found: ($, { id }) => (id === null ? $.evolve({ state: "missing" }) : $.evolve({ id })),
      FailedOpen: ($) => $.evolve({ state: "failed" }),
      ReadList: ($, { list }) => {
        if (list === undefined) {
          return $.evolve({ state: "failed" });
        }
        if (list !== null) {
          return $.evolve(withList($.model, list));
        }
        return $.model.state === "gone"
          ? $.model
          : $.evolve({ state: "gone" })
              .send(ToastProvider, notice(texts[$.props.locale].list.gone))
              .emit(ListEvents.Rewrote({ route: listsRoute }));
      },
      ReadPerson: ($, { person }) => $.evolve({ person }),
      ChangedLive: ($, { status }) => $.evolve({ live: status }),
      MeasuredPane: ($, { size }) => {
        const isWide = size.width >= MIN_WIDE;
        return isWide === $.model.isWide
          ? $.model
          : $.evolve({ isWide, isSheet: false, cell: null, isAddOpen: false });
      },
      Retitled: ($, { title }) => {
        const { id, list } = $.model;
        const text = title.trim().slice(0, 160);
        return id === null || text === "" || text === list?.snapshot.title
          ? $.model
          : $.run(change(id, Change.Retitled(), { type: "rename-list", title: text }));
      },
      Addressed: ($, { address }) =>
        address === null || address === $.props.address
          ? $.model
          : $.emit(ListEvents.Rewrote({ route: routeTo(address, $.props.isInventory) })),
      FailedAddress: ($) =>
        $.send(ToastProvider, notice(texts[$.props.locale].list.failedAlias, true)),
      ClickedCopy: ($) =>
        $.model.list === null
          ? $.model
          : $.run(
              CopyLink.make({ href: hrefOf(routeTo(addressOf($.model.list), false)) }).pipe(
                Command.match({
                  onSuccess: () => ListMessage.Copied(),
                  onFailure: () => ListMessage.FailedCopy(),
                }),
              ),
            ),
      Copied: ($) => $.send(ToastProvider, notice(texts[$.props.locale].list.copied)),
      FailedCopy: ($) => $.send(ToastProvider, notice(texts[$.props.locale].list.failedCopy, true)),
      ClickedReconnect: ($) =>
        $.model.id === null
          ? $.model
          : $.run(Reconnect.make({ id: $.model.id }).pipe(Command.asNoop)),
      Searched: ($, { text }) => $.evolve({ search: text }),
      Typed: ($, { row, field, text }) => {
        const fields = fieldsOf($.model, row);
        if (fields === undefined) {
          return $.model;
        }
        const typed = {
          fields: { ...fields, [field]: text },
          isTried: (row === NEW_ROW ? $.model.newItem : $.model.drafts[row])?.isTried === true,
          isSaving: false,
        };
        return row === NEW_ROW
          ? $.evolve({ newItem: typed })
          : $.evolve({ drafts: { ...$.model.drafts, [row]: typed } });
      },
      FocusedCell: ($, { cell }) => {
        const was = $.model.cell;
        if (was === null || was.row === cell.row) {
          return $.evolve({ cell });
        }
        const { drafts, commands } = saveRow($.model, was.row);
        return $.evolve({ cell, drafts }).run(...commands);
      },
      LeftSheet: ($) => {
        const { cell } = $.model;
        if (cell === null) {
          return $.model;
        }
        const { drafts, commands } = saveRow($.model, cell.row);
        return $.evolve({ cell: null, drafts }).run(...commands);
      },
      MovedCell: ($, { from, to }) => {
        const { isInventory, scope } = $.props;
        const rows = shownItems($.model, isInventory).map(({ id }) => id);
        const { rowId, field } = moveSpreadsheetLocation(
          { rowId: from.row, field: from.field },
          isInventory ? rows : [...rows, NEW_ROW],
          to,
        );
        return $.run(...focusCell(scope, { row: rowId, field }));
      },
      ClickedEdit: ($, { id }) => {
        const fields = fieldsOf($.model, id);
        if (fields === undefined) {
          return $.model;
        }
        const drafts = { ...($.model.isWide ? $.model.drafts : null), [id]: draftOf(fields) };
        return $.evolve({ drafts, isAddOpen: false }).run(
          ...focusCell($.props.scope, { row: id, field: "name" }),
        );
      },
      CanceledEdit: ($, { id }) => $.evolve({ drafts: without($.model.drafts, id) }),
      Submitted: ($, { row }) => {
        const { scope } = $.props;
        if (row !== NEW_ROW) {
          const { drafts, commands, problem } = saveRow($.model, row);
          return $.evolve({ drafts }).run(
            ...commands,
            ...(problem === undefined ? [] : focusCell(scope, { row, field: problem })),
          );
        }
        const { newItem, id, list } = $.model;
        if (id === null || newItem.isSaving) {
          return $.model;
        }
        const problem = firstProblem(newItem.fields, false);
        if (problem !== undefined) {
          return $.evolve({ newItem: { ...newItem, isTried: true } }).run(
            ...focusCell(scope, { row, field: problem }),
          );
        }
        const found = inventoryMatchSummary(
          matchInventoryName(newItem.fields.name, buildInventoryIndex(list?.snapshot.items ?? [])),
        );
        return found === undefined
          ? $.evolve({ newItem: { ...newItem, isSaving: true } }).run(add(id, newItem.fields))
          : $.evolve({ duplicate: { itemName: found.itemName, itemMeasure: found.measure } });
      },
      // Until the first tap is answered, more taps ask for the same.
      Checked: ($, { id, isChecked }) => {
        const item = itemOf($.model, id);
        return item === undefined || $.model.id === null || $.model.checks[id] !== undefined
          ? $.model
          : $.evolve({
              checks: { ...$.model.checks, [id]: isChecked },
              uncheckable: $.model.uncheckable.filter((each) => each !== id),
            }).run(
              change(
                $.model.id,
                Change.Checked({ id, name: item.name, isChecked }),
                { type: "set-item-checked", itemId: id, checked: isChecked },
                true,
              ),
            );
      },
      Stepped: ($, { id, by }) => {
        const item = itemOf($.model, id);
        if (item === undefined || $.model.id === null) {
          return $.model;
        }
        const { count, least, most } = countOf($.model, item);
        const quantity = Math.min(most, Math.max(least, count + by));
        return quantity === count
          ? $.model
          : $.evolve({ counts: { ...$.model.counts, [id]: quantity } }).run(
              change(
                $.model.id,
                Change.Counted({ id, name: item.name, isOut: item.checked && quantity === 0 }),
                { type: "update-item", itemId: id, changes: { quantity } },
              ),
            );
      },
      ClickedRemove: ($, { id }) => {
        const { isInventory, scope } = $.props;
        const item = itemOf($.model, id);
        if (item === undefined || $.model.id === null) {
          return $.model;
        }
        const { cell } = $.model;
        // In the sheet the focus goes on to the next row, or the one before the last.
        const rows = shownItems($.model, isInventory).map((each) => each.id);
        const at = rows.indexOf(id);
        const next = rows[at + 1] ?? (isInventory ? rows[at - 1] : NEW_ROW);
        return $.evolve({ drafts: without($.model.drafts, id) }).run(
          change($.model.id, Change.Removed({ id, name: item.name }), {
            type: "remove-item",
            itemId: id,
          }),
          ...(cell?.row === id && next !== undefined
            ? focusCell(scope, { row: next, field: cell.field })
            : []),
        );
      },
      ClickedRestore: ($, { archiveId }) => {
        const item = $.model.list?.snapshot.deletedItems.find(
          (each) => each.archiveId === archiveId,
        );
        return item === undefined || $.model.id === null
          ? $.model
          : $.run(
              change(
                $.model.id,
                Change.Restored({ id: item.id, name: item.name, isChecked: item.checked }),
                { type: "restore-item", archiveId },
              ),
            );
      },
      ClickedPurge: ($, { archiveId }) => {
        const item = $.model.list?.snapshot.deletedItems.find(
          (each) => each.archiveId === archiveId,
        );
        return item === undefined ? $.model : $.evolve({ purging: { archiveId, name: item.name } });
      },
      CanceledPurge: ($) => $.evolve({ purging: null }),
      ConfirmedPurge: ($) => {
        const { purging, id } = $.model;
        return purging === null || id === null
          ? $.model
          : $.evolve({ purging: null }).run(
              change(id, Change.Purged({ id: purging.archiveId, name: purging.name }), {
                type: "purge-deleted-item",
                archiveId: purging.archiveId,
              }),
            );
      },
      Changed: ($, { change: what, status, list }) => {
        const t = texts[$.props.locale];
        const { scope } = $.props;
        const isOk = status === "ok";
        const patch = settled($.model, what, isOk, list);
        const isNewer =
          list !== null && list.snapshot.revision >= ($.model.list?.snapshot.revision ?? 0);
        const next = $.evolve({
          ...patch,
          ...(isNewer ? withList({ ...$.model, ...patch }, list) : undefined),
        });
        if (status !== "ok") {
          return next.send(
            ToastProvider,
            notice(refusalOf(t, status, $.model.person?.isRemote === true), true),
          );
        }
        const said = saidOf(t, what);
        const told = said === undefined ? next : next.send(ToastProvider, notice(said));
        if (what._tag === "Added") {
          // The next item can be typed right away.
          return $.model.isWide || ($.model.isAddOpen && $.model.isKeepAdding)
            ? told.run(...focusCell(scope, { row: NEW_ROW, field: "name" }))
            : told;
        }
        return what._tag === "Retitled" && list !== null && list.snapshot.alias === null
          ? told.run(
              NameList.make({ id: list.id }).pipe(
                Command.match({
                  onSuccess: (address) => ListMessage.Addressed({ address }),
                  onFailure: () => ListMessage.FailedAddress(),
                }),
              ),
            )
          : told;
      },
      FailedChange: ($, { change: what }) =>
        $.evolve(settled($.model, what, false, null)).send(
          ToastProvider,
          notice(texts[$.props.locale].list.failedChange, true),
        ),
      PressedNew: ($) => {
        const { isInventory, scope } = $.props;
        if (isInventory || $.model.state !== "open") {
          return $.model;
        }
        return $.evolve({ isAddOpen: !$.model.isWide }).run(
          ...focusCell(scope, { row: NEW_ROW, field: "name" }),
        );
      },
      ClosedItemDialog: ($) => $.evolve({ isAddOpen: false }),
      ToggledKeepAdding: ($) => $.evolve({ isKeepAdding: !$.model.isKeepAdding }),
      CanceledDuplicate: ($) => $.evolve({ duplicate: null }),
      ConfirmedDuplicate: ($) => {
        const { id, newItem, duplicate } = $.model;
        return id === null || duplicate === null
          ? $.model
          : $.evolve({ duplicate: null, newItem: { ...newItem, isSaving: true } }).run(
              add(id, newItem.fields),
            );
      },
      PressedSearch: ($) =>
        $.run(
          HtmlCommand.focus(SearchInput.at($.props.scope), () => Component.noop),
          HtmlCommand.select(SearchInput.at($.props.scope), () => Component.noop),
        ),
      ToggledSheet: ($) => {
        const { isInventory, scope } = $.props;
        const { isSheet, isWide, cell } = $.model;
        if (isSheet) {
          const { drafts, commands } =
            cell === null ? { drafts: $.model.drafts, commands: [] } : saveRow($.model, cell.row);
          return $.evolve({ isSheet: false, cell: null, drafts }).run(...commands);
        }
        const row = shownItems($.model, isInventory)[0]?.id ?? NEW_ROW;
        return isWide && $.model.state === "open"
          ? $.evolve({ isSheet: true }).run(...focusCell(scope, { row, field: "name" }))
          : $.model;
      },
      OpenedHelp: ($) => $.evolve({ isHelpOpen: true }),
      ClosedHelp: ($) => $.evolve({ isHelpOpen: false }),
      ClickedHistory: ($, { id, name }) => $.evolve({ history: { id, name } }),
      ClosedHistory: ($) => $.evolve({ history: null }),
      PressedPublish: ($) => {
        const { list, person } = $.model;
        return list?.role === "local" && person !== undefined
          ? $.evolve({
              publishing: {
                name: person === null || person.username === null ? "" : null,
                isRunning: false,
                problem: null,
              },
            })
          : $.model;
      },
      TypedName: ($, { text }) =>
        $.model.publishing === null
          ? $.model
          : $.evolve({ publishing: { ...$.model.publishing, name: text, problem: null } }),
      ConfirmedPublish: ($) => {
        const { publishing, person, id } = $.model;
        if (publishing === null || publishing.isRunning || id === null) {
          return $.model;
        }
        const username = publishing.name === null ? person?.username : usernameOf(publishing.name);
        return username === undefined || username === null
          ? $.evolve({ publishing: { ...publishing, problem: "name" } })
          : $.evolve({ publishing: { ...publishing, isRunning: true, problem: null } }).run(
              PublishList.make({ id, username }).pipe(
                Command.match({
                  onSuccess: (result) => ListMessage.EndedPublish({ result }),
                  onFailure: () => ListMessage.FailedPublish(),
                }),
              ),
            );
      },
      // A running publish goes on: closing the dialog does not take it back.
      ClosedPublish: ($) => $.evolve({ publishing: null }),
      EndedPublish: ($, { result }) =>
        result === "ok"
          ? $.evolve({ publishing: null })
          : $.evolve({
              publishing: {
                name: $.model.publishing?.name ?? null,
                isRunning: false,
                problem: result === "missing" ? "failed" : result,
              },
            }),
      FailedPublish: ($) =>
        $.evolve({
          publishing: {
            name: $.model.publishing?.name ?? null,
            isRunning: false,
            problem: "failed",
          },
        }),
    },
    subscriptions: ({ model, props }) => {
      const { id, list } = model;
      return [
        Subscription.make(
          "person",
          watchPerson.pipe(Stream.map((person) => ListMessage.ReadPerson({ person }))),
        ),
        id !== null &&
          Subscription.make(
            `list:${id}`,
            watchList(id).pipe(Stream.map((read) => ListMessage.ReadList({ list: read }))),
          ),
        id !== null &&
          list !== null &&
          list.role !== "local" &&
          model.state === "open" &&
          Subscription.make(
            `live:${id}`,
            watchLive(id).pipe(Stream.map((status) => ListMessage.ChangedLive({ status }))),
          ),
        ...(props.isFocused && model.state === "open" && !isInDialog(model)
          ? [
              Subscription.make(
                "chords",
                Hotkeys.stream<ListMessage>({
                  bindings: [
                    {
                      keys: chords.sheet,
                      whileTyping: "Allow",
                      mapEvent: () => ListMessage.ToggledSheet(),
                    },
                    {
                      keys: chords.publish,
                      whileTyping: "Allow",
                      mapEvent: () => ListMessage.PressedPublish(),
                    },
                  ],
                }),
              ),
              HtmlSubscription.shortcuts([
                { key: "f", message: ListMessage.PressedSearch() },
                { key: "n", message: ListMessage.PressedNew() },
              ]),
            ]
          : []),
      ];
    },
    view: (h, model) => {
      const { scope, address, isInventory, locale } = h.props;
      const t = texts[locale];
      const { list, state } = model;
      const items: ReadonlyArray<ListItem> = shownItems(model, isInventory);
      const context: Context = {
        scope,
        model,
        isInventory,
        items,
        match: matchInventoryName(
          model.newItem.fields.name,
          buildInventoryIndex(list?.snapshot.items ?? []),
        ),
      };
      const body = () => {
        if (state === "missing") {
          return noticeView(h, t, t.list.missing, t.list.aboutMissing);
        }
        if (state === "failed") {
          return noticeView(h, t, t.list.failedOpen, "");
        }
        if (state !== "open" || list === null) {
          return h.div
            .class("flex h-full min-h-0 flex-col")
            .children(
              h.p.class("canvas-notice min-h-0 flex-1").children(t.list.loading),
              SiteFooter(h),
            );
        }
        return h.div
          .class("keweke-list")
          .children(
            headView(h, t, address, context, list),
            h.div
              .class("keweke-scroller")
              .children(
                bannerView(h, t, model, list),
                model.isSheet && h.p.class("keweke-sheet-note").children(t.sheet.about),
                itemsView(h, t, context),
                deletedView(h, t, context, locale),
                SiteFooter(h),
              ),
            itemDialog(h, t, context),
            duplicateDialog(h, t, context),
            purgeDialog(h, t, context),
            historyDialog(h, t, context, locale),
            publishDialog(h, t, context),
            helpDialog(h, t, context),
          );
      };
      return h.div
        .class("h-full")
        .attr("lang", locale)
        .onMount(Measure().pipe(Mount.map((size) => ListMessage.MeasuredPane({ size }))))
        .children(body());
    },
  })
  .pipe(Component.provide(listsLayer));

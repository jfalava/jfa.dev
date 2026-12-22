import Add01Icon from "@hugeicons/core-free-icons/Add01Icon";
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
import MinusSignIcon from "@hugeicons/core-free-icons/MinusSignIcon";
import PencilEdit02Icon from "@hugeicons/core-free-icons/PencilEdit02Icon";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import TransactionHistoryIcon from "@hugeicons/core-free-icons/TransactionHistoryIcon";
import type { ListIdentity } from "@jfa.dev/common/identities";
import type { DeletedListItem, ListItem } from "@jfa.dev/common/lists";
import { Icon } from "@jfalava/ui-effect-ui/icon";
import { Ledger } from "@jfalava/ui-effect-ui/ledger";
import type { LedgerColumn } from "@jfalava/ui-effect-ui/ledger";
import type { Html } from "effect/ui/html";

import type { Person } from "../../keweke/model.ts";
import { inventoryMatchSummary } from "../../keweke/rules/inventory-match.ts";
import type { InventoryMatch } from "../../keweke/rules/inventory-match.ts";
import type { Text } from "../../keweke/text/index.ts";
import { iconButton } from "../canvas/controls.ts";

import { ListMessage, NEW_ROW, cellAt, countOf, fieldsOf, problemsOf } from "./list-model.ts";
import type { Context, H, ItemField } from "./list-model.ts";
import { avatar } from "./parts.ts";

/**
 * The items of a list: a table whose rows turn into fields to edit them, one by one or all at
 * once as a sheet. A narrow pane has a shorter table, and edits in a dialog.
 */

// FIELDS

const lengths: Record<ItemField, number> = {
  name: 200,
  quantity: 6,
  unit: 32,
  amount: 64,
  category: 64,
};

const isMod = ({ ctrl, meta }: Html.KeyPayload) => ctrl || meta;

/** The keys of a sheet's cell. Left and Right leave it from the ends of its text. */
const sheetKey = (
  event: Html.KeyPayload,
  row: string,
  field: ItemField,
  length: number,
): ListMessage | undefined => {
  const { key, shift, selectionStart, selectionEnd } = event;
  const to = (direction: (typeof ListMessage.cases.MovedCell.Type)["to"]) =>
    ListMessage.MovedCell({ from: { row, field }, to: direction });
  const isAll = selectionStart === 0 && selectionEnd === length;
  switch (key) {
    case "ArrowUp":
      return to("up");
    case "ArrowDown":
      return to("down");
    case "ArrowLeft":
      return isAll || selectionEnd === 0 ? to("left") : undefined;
    case "ArrowRight":
      return isAll || selectionStart === length ? to("right") : undefined;
    case "Tab":
      // The new row's last cell adds it, as Enter does.
      return row === NEW_ROW && field === "category" && !shift
        ? ListMessage.Submitted({ row })
        : to(shift ? "previous" : "next");
    case "Enter":
      return row === NEW_ROW ? ListMessage.Submitted({ row }) : to(shift ? "up" : "down");
    case "Escape":
      return ListMessage.ToggledSheet();
    case "Backspace":
    case "Delete":
      return isMod(event) && row !== NEW_ROW ? ListMessage.ClickedRemove({ id: row }) : undefined;
    default:
      return undefined;
  }
};

const rowKey = ({ key }: Html.KeyPayload, row: string): ListMessage | undefined => {
  if (key === "Enter") {
    return ListMessage.Submitted({ row });
  }
  return key === "Escape" && row !== NEW_ROW ? ListMessage.CanceledEdit({ id: row }) : undefined;
};

const labelOf = (t: Text, row: string, itemName: string, field: ItemField): string =>
  row === NEW_ROW
    ? {
        name: t.item.newName,
        quantity: t.item.newQuantity,
        unit: t.item.newUnit,
        amount: t.item.newAmount,
        category: t.item.newCategory,
      }[field]
    : {
        name: t.item.editName,
        quantity: t.item.editQuantity,
        unit: t.item.editUnit,
        amount: t.item.editAmount,
        category: t.item.editCategory,
      }[field](itemName);

const placeholderOf = (t: Text, row: string, field: ItemField): string | undefined => {
  if (row !== NEW_ROW) {
    return field === "amount" ? t.item.optional : undefined;
  }
  return field === "name"
    ? t.item.exampleName
    : field === "unit"
      ? t.item.exampleUnit
      : field === "amount"
        ? t.item.exampleAmount
        : undefined;
};

/** One field of a row, with what is wrong with it under it. */
export const fieldView = (h: H, t: Text, context: Context, row: string, field: ItemField) => {
  const { scope, model, isInventory } = context;
  const value = fieldsOf(model, row)?.[field] ?? "";
  const itemName = model.list?.snapshot.items.find(({ id }) => id === row)?.name ?? "";
  const problem = problemsOf(row === NEW_ROW ? model.newItem : model.drafts[row], isInventory)[
    field
  ];
  const id = `${scope}-${row}-${field}`;
  return h.div.class("keweke-field").children(
    h.input
      .ref(cellAt(scope, row, field))
      .class("keweke-input")
      .attrs({
        id,
        "aria-label": labelOf(t, row, itemName, field),
        "aria-invalid": problem === undefined ? undefined : "true",
        "aria-describedby": problem === undefined ? undefined : `${id}-problem`,
        placeholder: placeholderOf(t, row, field),
        maxlength: String(lengths[field]),
        inputmode: field === "quantity" ? "numeric" : undefined,
        autocomplete: "off",
      })
      .value(value)
      .on("input", ({ value: text }) => ListMessage.Typed({ row, field, text }))
      .on("focus", () =>
        model.isSheet ? ListMessage.FocusedCell({ cell: { row, field } }) : undefined,
      )
      .on(
        "keydown",
        (event) =>
          event.composing
            ? undefined
            : model.isSheet
              ? sheetKey(event, row, field, value.length)
              : rowKey(event, row),
        { preventDefault: true },
      ),
    problem !== undefined &&
      h.span.class("keweke-problem").attr("id", `${id}-problem`).children(t.problem[problem]),
  );
};

export const matchView = (h: H, t: Text, match: InventoryMatch) => {
  const found = inventoryMatchSummary(match);
  return h.span
    .class("keweke-match")
    .attr("role", "status")
    .children(
      found === undefined
        ? ""
        : t.item.alreadyInInventory({ itemName: found.itemName, itemMeasure: found.measure }),
    );
};

// AN ITEM

/** `2 box (3 bags each)`. */
const measureOf = (
  t: Text,
  { quantity, unit, amount }: Pick<ListItem, "quantity" | "unit" | "amount">,
) => `${quantity} ${unit}${amount === "" ? "" : ` ${t.item.amountEach(amount)}`}`;

/** A signature keeps the name of its day; this browser's user goes by the one they have now. */
const nameOf = (t: Text, { id, username }: ListIdentity, person: Person | null) =>
  (person?.userId === id ? person.username : null) ?? username ?? t.user.yourName;

const signatureView = (h: H, t: Text, item: ListItem, person: Person | null) => {
  const { createdBy, updatedBy } = item;
  const isEdited =
    item.updatedAt !== item.createdAt ||
    (createdBy !== null && updatedBy !== null && createdBy.id !== updatedBy.id);
  const signer = (isEdited ? updatedBy : createdBy) ?? updatedBy ?? createdBy;
  if (signer === null) {
    return h.span.class("keweke-signature").children(t.item.unsigned);
  }
  const title = [
    createdBy && t.item.addedBy(nameOf(t, createdBy, person)),
    isEdited && updatedBy && t.item.editedBy(nameOf(t, updatedBy, person)),
  ]
    .filter(Boolean)
    .join(" · ");
  return h.span
    .class("keweke-signature")
    .attr("title", title)
    .children(avatar(h, signer, 16), h.span.children(nameOf(t, signer, person)));
};

const checkView = (h: H, t: Text, { model }: Context, item: ListItem) => {
  const { id, name } = item;
  const hasFailed = model.uncheckable.includes(id);
  const label = item.checked ? t.item.restoreToList(name) : t.item.markPurchased(name);
  return h.input
    .class("keweke-check")
    .attrs({
      type: "checkbox",
      "aria-label": hasFailed ? t.item.failedMark(name) : label,
      "aria-invalid": hasFailed ? "true" : undefined,
      title: hasFailed ? t.item.failedMark(name) : label,
    })
    .checked(model.checks[id] ?? item.checked)
    .on("change", () => ListMessage.Checked({ id, isChecked: !item.checked }));
};

const countView = (h: H, t: Text, { model }: Context, item: ListItem) => {
  const { id, name } = item;
  const { count, least, most } = countOf(model, item);
  return h.span.class("keweke-count").children(
    iconButton(h, t.item.decrease(name), MinusSignIcon, ListMessage.Stepped({ id, by: -1 }), {
      isDisabled: count <= least,
    }),
    h.span.children(String(count)),
    iconButton(h, t.item.increase(name), Add01Icon, ListMessage.Stepped({ id, by: 1 }), {
      isDisabled: count >= most,
    }),
  );
};

const actionsOf = (h: H, t: Text, { model }: Context, { id, name }: ListItem) => {
  const isEditing = model.isWide && !model.isSheet && model.drafts[id] !== undefined;
  return h.div.class("keweke-actions").children(
    ...(isEditing
      ? [
          iconButton(h, t.common.save, Tick02Icon, ListMessage.Submitted({ row: id }), {
            isDisabled: model.drafts[id]?.isSaving === true,
          }),
          iconButton(h, t.common.cancel, Cancel01Icon, ListMessage.CanceledEdit({ id })),
        ]
      : [
          model.list?.role !== "local" &&
            iconButton(
              h,
              t.item.showHistory(name),
              TransactionHistoryIcon,
              ListMessage.ClickedHistory({ id, name }),
            ),
          !model.isSheet &&
            iconButton(h, t.item.edit(name), PencilEdit02Icon, ListMessage.ClickedEdit({ id })),
          iconButton(h, t.item.remove(name), Delete02Icon, ListMessage.ClickedRemove({ id })),
        ]),
  );
};

// THE TABLE

type Row = ListItem | typeof NEW_ROW;

const wideColumns = (
  h: H,
  t: Text,
  context: Context,
): ReadonlyArray<LedgerColumn<Row, ListMessage>> => {
  const { model } = context;
  const isEditing = (row: Row) =>
    row === NEW_ROW || model.isSheet || model.drafts[row.id] !== undefined;
  const idOf = (row: Row) => (row === NEW_ROW ? NEW_ROW : row.id);
  /** A column of plain text, which turns into a field. */
  const text = (field: "unit" | "amount" | "category", heading: string, width: string) => ({
    id: field,
    heading,
    className: width,
    cell: (row: Row) =>
      row === NEW_ROW || isEditing(row)
        ? fieldView(h, t, context, idOf(row), field)
        : row[field] || "—",
  });
  return [
    {
      id: "check",
      heading: t.item.purchasedColumn,
      isHeadingHidden: true,
      className: "w-10",
      cell: (row) => (row === NEW_ROW ? "" : checkView(h, t, context, row)),
    },
    {
      id: "name",
      heading: t.item.item,
      isRowHeader: true,
      className: "min-w-44 font-medium",
      cell: (row) =>
        row === NEW_ROW
          ? h.div.children(
              fieldView(h, t, context, NEW_ROW, "name"),
              matchView(h, t, context.match),
            )
          : isEditing(row)
            ? fieldView(h, t, context, row.id, "name")
            : row.name,
    },
    {
      id: "quantity",
      heading: t.item.quantity,
      className: "w-28",
      cell: (row) =>
        row === NEW_ROW || isEditing(row)
          ? fieldView(h, t, context, idOf(row), "quantity")
          : countView(h, t, context, row),
    },
    text("unit", t.item.unit, "w-28"),
    text("amount", t.item.amount, "w-36"),
    text("category", t.item.category, "w-36"),
    {
      id: "signed",
      heading: t.item.signed,
      className: "w-36 @max-5xl:hidden",
      cell: (row) => (row === NEW_ROW ? "" : signatureView(h, t, row, model.person ?? null)),
    },
    {
      id: "actions",
      heading: t.common.actions,
      isHeadingHidden: true,
      className: "w-28",
      cell: (row) =>
        row === NEW_ROW
          ? h.div
              .class("keweke-actions")
              .children(
                iconButton(h, t.item.add, Add01Icon, ListMessage.Submitted({ row: NEW_ROW })),
              )
          : actionsOf(h, t, context, row),
    },
  ];
};

const narrowColumns = (
  h: H,
  t: Text,
  context: Context,
): ReadonlyArray<LedgerColumn<ListItem, ListMessage>> => [
  {
    id: "check",
    heading: t.item.purchasedColumn,
    isHeadingHidden: true,
    className: "w-11",
    cell: (item) => checkView(h, t, context, item),
  },
  {
    id: "name",
    heading: t.item.item,
    isRowHeader: true,
    className: "w-full max-w-0",
    cell: (item) =>
      h.div
        .class("grid gap-1")
        .children(
          h.span.class("truncate font-medium").children(item.name),
          h.span
            .class("truncate text-xs font-normal text-muted-foreground")
            .children(`${measureOf(t, item)} · ${item.category}`),
        ),
  },
  {
    id: "actions",
    heading: t.common.actions,
    isHeadingHidden: true,
    cell: (item) =>
      h.div
        .class("grid justify-items-end gap-1")
        .children(countView(h, t, context, item), actionsOf(h, t, context, item)),
  },
];

const emptyOf = (t: Text, { model, isInventory }: Context) =>
  model.search.trim() !== "" ? t.list.noMatch : isInventory ? t.list.noPurchased : t.list.noItems;

export const itemsView = (h: H, t: Text, context: Context) => {
  const { model, isInventory, items } = context;
  const label = isInventory ? t.common.inventory : t.common.list;
  if (!model.isWide) {
    return Ledger<ListItem, ListMessage, string>(h, {
      label,
      columns: narrowColumns(h, t, context),
      rows: items,
      rowId: ({ id }) => id,
      empty: emptyOf(t, context),
      className: "keweke-items",
    });
  }
  const rows: ReadonlyArray<Row> = isInventory ? items : [...items, NEW_ROW];
  return h.div
    .on("focusout", ({ within }) =>
      model.isSheet && !within ? ListMessage.LeftSheet() : undefined,
    )
    .children(
      Ledger<Row, ListMessage, string>(h, {
        label: model.isSheet ? t.sheet.caption : label,
        columns: wideColumns(h, t, context),
        rows,
        rowId: (row) => (row === NEW_ROW ? NEW_ROW : row.id),
        rowClass: (row) => (row === NEW_ROW ? "keweke-new" : undefined),
        empty: emptyOf(t, context),
        className: "keweke-items keweke-wide",
      }),
    );
};

// WHAT WAS DELETED

export const deletedView = (h: H, t: Text, { model }: Context, locale: string) => {
  const deleted = model.list?.snapshot.deletedItems ?? [];
  if (deleted.length === 0) {
    return null;
  }
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const about = (item: DeletedListItem) =>
    [
      measureOf(t, item),
      item.category,
      `${t.item.deletedOn} ${day.format(new Date(item.deletedAt))}`,
      ...(item.deletedBy === null
        ? []
        : [`${t.item.deletedBy} ${nameOf(t, item.deletedBy, model.person ?? null)}`]),
    ].join(" · ");
  return h.details.class("keweke-deleted").children(
    h.summary.children(`${t.item.deletedItems} (${deleted.length})`),
    h.ul.children(
      deleted.toReversed().map((item) =>
        h.li.key(item.archiveId).children(
          h.div
            .class("grid min-w-0 flex-1 gap-1")
            .children(
              h.span.class("truncate font-medium").children(item.name),
              h.span.class("text-xs text-muted-foreground").children(about(item)),
            ),
          model.list?.role !== "local" &&
            iconButton(
              h,
              t.item.showHistory(item.name),
              TransactionHistoryIcon,
              ListMessage.ClickedHistory({ id: item.id, name: item.name }),
            ),
          h.button
            .class("ui-button")
            .attrs({
              type: "button",
              "data-size": "sm",
              "aria-label": t.item.restoreNamed(item.name),
            })
            .on("click", ListMessage.ClickedRestore({ archiveId: item.archiveId }))
            .children(t.item.restore),
          iconButton(
            h,
            t.item.deleteForeverNamed(item.name),
            Delete02Icon,
            ListMessage.ClickedPurge({ archiveId: item.archiveId }),
          ),
        ),
      ),
    ),
  );
};

/** The button that adds an item where the table has no row for it. */
export const addButton = (h: H, t: Text) =>
  h.button
    .class("ui-button keweke-add")
    .attrs({
      type: "button",
      "data-variant": "primary",
      "aria-label": t.item.add,
      title: t.item.add,
    })
    .on("click", ListMessage.PressedNew())
    .children(Icon(h, Add01Icon, "ui-icon-sm"));

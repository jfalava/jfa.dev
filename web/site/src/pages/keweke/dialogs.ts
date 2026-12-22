import * as Hotkeys from "@jfalava/ui-effect-ui/hotkeys";

import type { Text } from "../../keweke/text/index.ts";
import type { Locale } from "../../keweke/text/locale.ts";

import { HistoryPanel } from "./HistoryPanel.ts";
import { fieldView, matchView } from "./items.ts";
import { ListMessage, NEW_ROW, chords, fieldsOf } from "./list-model.ts";
import type { Context, H, ItemField } from "./list-model.ts";
import { actionsView, dialogView } from "./parts.ts";

/** The dialogs over the page of a list. */

/** A new item, or the one in editing, where the pane has no room for fields in the table. */
export const itemDialog = (h: H, t: Text, context: Context) => {
  const { model } = context;
  const [edited] = Object.keys(model.drafts);
  const row = model.isAddOpen ? NEW_ROW : (edited ?? NEW_ROW);
  const isNew = row === NEW_ROW;
  const close = isNew ? ListMessage.ClosedItemDialog() : ListMessage.CanceledEdit({ id: row });
  const field = (name: ItemField, label: string) =>
    h.div
      .class("keweke-dialog-field")
      .children(
        h.span.attr("aria-hidden", "true").children(label),
        fieldView(h, t, context, row, name),
        isNew && name === "name" && matchView(h, t, context.match),
      );
  return dialogView(h, {
    key: "item",
    isOpen: !model.isWide && (model.isAddOpen || edited !== undefined) && model.duplicate === null,
    title: isNew ? t.item.new : t.item.edit(fieldsOf(model, row)?.name ?? ""),
    onClose: close,
    children: [
      h.div
        .class("keweke-dialog-fields")
        .children(
          field("name", t.item.item),
          field("quantity", t.item.quantity),
          field("unit", t.item.unit),
          field("amount", t.item.amount),
          field("category", t.item.category),
        ),
      isNew &&
        h.label
          .class("flex items-center gap-2 text-sm")
          .children(
            h.input
              .class("keweke-check")
              .attr("type", "checkbox")
              .checked(model.isKeepAdding)
              .on("change", ListMessage.ToggledKeepAdding()),
            t.item.keepAdding,
          ),
      actionsView(
        h,
        { label: t.common.cancel, message: close },
        {
          label: isNew ? t.item.add : t.common.save,
          message: ListMessage.Submitted({ row }),
          variant: "primary",
          isDisabled: (isNew ? model.newItem : model.drafts[row])?.isSaving === true,
        },
      ),
    ],
  });
};

export const duplicateDialog = (h: H, t: Text, { model }: Context) => {
  const { duplicate, newItem } = model;
  const { name, quantity, unit } = newItem.fields;
  return dialogView(h, {
    key: "duplicate",
    isOpen: duplicate !== null,
    title: t.item.duplicateTitle,
    onClose: ListMessage.CanceledDuplicate(),
    children: [
      h.p.children(t.item.aboutDuplicate),
      h.dl
        .class("keweke-facts")
        .children(
          h.dt.children(t.item.adding),
          h.dd.children(`${name.trim()} (${quantity} ${unit.trim()})`),
          h.dt.children(t.common.inventory),
          h.dd.children(
            duplicate === null ? "" : `${duplicate.itemName} (${duplicate.itemMeasure})`,
          ),
        ),
      h.p.children(t.item.adviseDuplicate),
      actionsView(
        h,
        { label: t.common.cancel, message: ListMessage.CanceledDuplicate() },
        {
          label: t.item.addAnyway,
          message: ListMessage.ConfirmedDuplicate(),
          variant: "primary",
        },
      ),
    ],
  });
};

export const purgeDialog = (h: H, t: Text, { model: { purging } }: Context) =>
  dialogView(h, {
    key: "purge",
    isOpen: purging !== null,
    title: t.item.deleteForeverNamed(purging?.name ?? ""),
    onClose: ListMessage.CanceledPurge(),
    children: [
      actionsView(
        h,
        { label: t.common.keep, message: ListMessage.CanceledPurge() },
        {
          label: t.item.deleteForever,
          message: ListMessage.ConfirmedPurge(),
          variant: "destructive",
        },
      ),
    ],
  });

export const historyDialog = (h: H, t: Text, { model }: Context, locale: Locale) => {
  const { history, id } = model;
  return dialogView(h, {
    key: "history",
    isOpen: history !== null,
    title: t.history.title(history?.name ?? ""),
    onClose: ListMessage.ClosedHistory(),
    className: "keweke-dialog-wide",
    children: [
      history !== null &&
        id !== null &&
        HistoryPanel(h, { key: history.id, props: { list: id, item: history.id, locale } }),
      actionsView(h, { label: t.common.close, message: ListMessage.ClosedHistory() }),
    ],
  });
};

export const publishDialog = (h: H, t: Text, { scope, model }: Context) => {
  const { publishing, list } = model;
  const nameId = `${scope}-publisher`;
  const alias = list?.snapshot.alias ?? null;
  const problem = publishing?.problem ?? null;
  const problemView =
    problem !== null &&
    h.p
      .class("keweke-problem")
      .attrs({ id: `${nameId}-problem`, role: "alert" })
      .children(problem === "name" ? t.user.invalidName : t.publish[problem]);
  return dialogView(h, {
    key: "publish",
    isOpen: publishing !== null,
    title: t.publish.title,
    onClose: ListMessage.ClosedPublish(),
    children: [
      h.p.children(t.publish.about),
      h.p.children(t.publish.creates),
      h.dl
        .class("keweke-facts")
        .children(
          h.dt.children(t.publish.id),
          h.dd.children(list?.id ?? ""),
          alias !== null && h.dt.children(t.publish.alias),
          alias !== null && h.dd.children(alias),
        ),
      publishing !== null &&
        publishing.name !== null &&
        h.div.class("ui-field").children(
          h.label.attr("for", nameId).children(t.publish.name),
          h.input
            .attrs({
              id: nameId,
              maxlength: "48",
              autocomplete: "username",
              "aria-invalid": problem === "name" ? "true" : undefined,
              "aria-describedby": `${nameId}-about`,
            })
            .value(publishing.name)
            .on("input", ({ value }) => ListMessage.TypedName({ text: value }))
            .on("keydown", ({ key, composing }) =>
              key === "Enter" && !composing ? ListMessage.ConfirmedPublish() : undefined,
            ),
          h.p
            .class("text-xs text-muted-foreground")
            .attr("id", `${nameId}-about`)
            .children(t.publish.aboutName),
        ),
      problemView,
      actionsView(
        h,
        { label: t.common.cancel, message: ListMessage.ClosedPublish() },
        {
          label: publishing?.isRunning === true ? t.publish.running : t.publish.confirm,
          message: ListMessage.ConfirmedPublish(),
          variant: "primary",
          isDisabled: publishing?.isRunning === true,
        },
      ),
    ],
  });
};

export const helpDialog = (h: H, t: Text, { model }: Context) => {
  const guide = (label: string, about: string, example: string) => [
    h.dt.children(label),
    h.dd.children(about, h.span.class("block text-muted-foreground").children(example)),
  ];
  return dialogView(h, {
    key: "help",
    isOpen: model.isHelpOpen,
    title: t.list.help,
    onClose: ListMessage.ClosedHelp(),
    children: [
      h.p.children(t.help.about),
      h.p.children(t.help.showsAs),
      h.dl
        .class("keweke-facts")
        .children(
          ...guide(t.item.item, t.help.name, t.help.nameExample),
          ...guide(t.item.quantity, t.help.quantity, t.help.quantityExample),
          ...guide(t.item.unit, t.help.unit, t.help.unitExample),
          ...guide(t.item.amount, t.help.amount, t.help.amountExample),
          ...guide(t.item.category, t.help.category, t.help.categoryExample),
        ),
      h.h3.children(t.help.inventory),
      h.p.children(t.help.aboutInventory),
      h.h3.children(t.list.spreadsheet),
      h.p.children(t.help.openSheet(Hotkeys.labelOf(chords.sheet))),
      h.p.children(t.help.moveInSheet(Hotkeys.labelOf(chords.removeRow))),
      h.h3.children(t.help.shortcuts),
      h.p.children(t.help.aboutShortcuts({ searchShortcut: "F", newItemShortcut: "N" })),
      actionsView(h, { label: t.common.close, message: ListMessage.ClosedHelp() }),
    ],
  });
};

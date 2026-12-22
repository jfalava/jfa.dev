import Add01Icon from "@hugeicons/core-free-icons/Add01Icon";
import DragDropVerticalIcon from "@hugeicons/core-free-icons/DragDropVerticalIcon";
import Image01Icon from "@hugeicons/core-free-icons/Image01Icon";
import MoreHorizontalIcon from "@hugeicons/core-free-icons/MoreHorizontalIcon";
import SquareIcon from "@hugeicons/core-free-icons/SquareIcon";
import SquareLock01Icon from "@hugeicons/core-free-icons/SquareLock01Icon";
import SquareUnlock01Icon from "@hugeicons/core-free-icons/SquareUnlock01Icon";
import TextFontIcon from "@hugeicons/core-free-icons/TextFontIcon";
import ViewIcon from "@hugeicons/core-free-icons/ViewIcon";
import ViewOffIcon from "@hugeicons/core-free-icons/ViewOffIcon";
import { Icon } from "@jfalava/ui-effect-ui/icon";
import type { IconData } from "@jfalava/ui-effect-ui/icon";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ContextMenu, SortableList } from "effect/ui/kit";
import type { SortableListAnnouncement } from "effect/ui/kit";

import { Edit, layerOf } from "../../opengraph/editor.ts";
import { BACKGROUND, Project } from "../../opengraph/model.ts";
import type { Layer } from "../../opengraph/model.ts";

import { DraftField, MenuButton, iconButton, itemsOf, menuList, pickedIn } from "./controls.ts";
import type { MenuEntry } from "./controls.ts";

/** A canvas's layers, the top one first: pick, rename, reorder, hide, lock and add them. */

const LayersMessage = UiSchema.TaggedEnum({
  Edited: { edit: Edit },
  TypedSearch: { text: Schema.String },
  OpenedMenu: { menu: Schema.Literals(["add", "all"]) },
  OpenedRowMenu: { id: Schema.String },
  ClosedMenu: {},
  PickedAddImage: {},
  StartedRename: { id: Schema.String },
  FinishedRename: { id: Schema.String, name: Schema.String },
  CanceledRename: {},
});
type LayersMessage = typeof LayersMessage.Type;

const LayersEvents = UiSchema.TaggedEnum({
  Edited: { edit: Edit },
  /** Asks the page to open the file picker. */
  PickedAddImage: {},
  /** The layer being renamed, `null` once done. The page holds it, as a shortcut starts it too. */
  ChangedRenaming: { id: Schema.NullOr(Schema.String) },
});

type H = Html.H<LayersMessage>;

const edited = (edit: Edit) => LayersMessage.Edited({ edit });

const icons: Record<Layer["type"], IconData> = {
  text: TextFontIcon,
  shape: SquareIcon,
  image: Image01Icon,
};

const addEntries: ReadonlyArray<MenuEntry<LayersMessage>> = [
  { value: "text", label: "Text", message: edited(Edit.AddedText()) },
  { value: "shape", label: "Shape", message: edited(Edit.AddedShape()) },
  { value: "image", label: "Image…", message: LayersMessage.PickedAddImage() },
];

const allEntries = (project: Project): ReadonlyArray<MenuEntry<LayersMessage>> => {
  const others = project.layers.filter((layer) => layer.id !== BACKGROUND);
  const none = (isWanted: (layer: Layer) => boolean) => !others.some(isWanted);
  const entry = (
    value: string,
    label: string,
    edit: Edit,
    options: Pick<MenuEntry<LayersMessage>, "disabled" | "separatorBefore"> = {},
  ) => ({ value, label, message: edited(edit), ...options });
  return [
    entry("show", "Show all", Edit.ShowedAll({ isVisible: true }), {
      disabled: none((layer) => !layer.visible),
    }),
    entry("hide", "Hide all", Edit.ShowedAll({ isVisible: false }), {
      disabled: none((layer) => layer.visible),
    }),
    entry("lock", "Lock all", Edit.LockedAll({ isLocked: true }), {
      disabled: none((layer) => !layer.locked),
    }),
    entry("unlock", "Unlock all", Edit.LockedAll({ isLocked: false }), {
      disabled: none((layer) => layer.locked),
    }),
    entry("sort", "Sort by name", Edit.SortedByName(), { separatorBefore: true }),
    entry("reverse", "Reverse order", Edit.ReversedOrder()),
    entry("remove-hidden", "Delete hidden", Edit.RemovedHidden(), {
      disabled: none((layer) => !layer.visible),
      separatorBefore: true,
    }),
    entry("remove-all", "Delete all", Edit.RemovedAll(), { disabled: others.length === 0 }),
  ];
};

const rowEntries = (layer: Layer | undefined): ReadonlyArray<MenuEntry<LayersMessage>> => {
  if (layer === undefined) {
    return [];
  }
  const { id, locked: disabled } = layer;
  return [
    { value: "rename", label: "Rename", disabled, message: LayersMessage.StartedRename({ id }) },
    { value: "duplicate", label: "Duplicate", disabled, message: edited(Edit.Duplicated({ id })) },
    {
      value: "center",
      label: "Center on the canvas",
      disabled,
      message: edited(Edit.Centered({ id })),
    },
    {
      value: "remove",
      label: "Delete",
      disabled,
      separatorBefore: true,
      message: edited(Edit.Removed({ id })),
    },
  ];
};

const announce = (project: Project, announcement: SortableListAnnouncement | undefined) => {
  if (announcement === undefined) {
    return "";
  }
  const name = layerOf(project, announcement.id)?.name ?? "Layer";
  const place = `${announcement.position} of ${announcement.count}`;
  return {
    PickedUp: `${name} picked up at ${place}. Move it with the arrow keys, drop it with Enter.`,
    Moved: `${name} would land at ${place}.`,
    Dropped: `${name} dropped at ${place}.`,
    Cancelled: `${name} stays at ${place}.`,
  }[announcement._tag];
};

const rowView = (h: H, scope: string, layer: Layer, isRenaming: boolean) => {
  const { id, name, visible, locked } = layer;
  const toggle = (patch: { readonly visible: boolean } | { readonly locked: boolean }) =>
    edited(Edit.Patched({ id, patch, isRunning: false }));
  return [
    isRenaming
      ? DraftField(h, {
          key: "rename",
          props: {
            id: `${scope}-rename`,
            value: name,
            label: `Rename ${name}`,
            className: "canvas-layer-rename",
            isFocused: true,
          },
          onEmit: {
            Committed: ({ text }) => LayersMessage.FinishedRename({ id, name: text }),
            Canceled: () => LayersMessage.CanceledRename(),
          },
        })
      : h.button
          .key("name")
          .class("canvas-layer-name")
          .attr("type", "button")
          .on("click", edited(Edit.Selected({ id })))
          .on(
            "dblclick",
            locked ? edited(Edit.Selected({ id })) : LayersMessage.StartedRename({ id }),
          )
          .children(Icon(h, icons[layer.type], "ui-icon-sm"), h.span.children(name)),
    iconButton(
      h,
      visible ? `Hide ${name}` : `Show ${name}`,
      visible ? ViewIcon : ViewOffIcon,
      toggle({ visible: !visible }),
    ),
    iconButton(
      h,
      locked ? `Unlock ${name}` : `Lock ${name}`,
      locked ? SquareLock01Icon : SquareUnlock01Icon,
      toggle({ locked: !locked }),
    ),
  ];
};

export const LayersPanel = Html.component({
  name: "LayersPanel",
  props: Schema.Struct({
    /** Prefixes its element ids, so a canvas can show in several tabs at once. */
    scope: Schema.String,
    project: Project,
    selected: Schema.NullOr(Schema.String),
    renaming: Schema.NullOr(Schema.String),
  }),
  model: Schema.Struct({
    search: Schema.String,
    menu: Schema.NullOr(Schema.Literals(["add", "all"])),
    /** The layer the right-click menu is open for. */
    row: Schema.NullOr(Schema.String),
  }),
  message: LayersMessage,
  events: LayersEvents,
}).make({
  init: () => ({ search: "", menu: null, row: null }),
  update: {
    Edited: ($, { edit }) => $.emit(LayersEvents.Edited({ edit })),
    TypedSearch: ($, { text }) => $.evolve({ search: text }),
    OpenedMenu: ($, { menu }) => $.evolve({ menu }),
    OpenedRowMenu: ($, { id }) =>
      $.evolve({ row: id }).emit(LayersEvents.Edited({ edit: Edit.Selected({ id }) })),
    ClosedMenu: ($) => $.evolve({ menu: null, row: null }),
    PickedAddImage: ($) => $.emit(LayersEvents.PickedAddImage()),
    StartedRename: ($, { id }) => $.emit(LayersEvents.ChangedRenaming({ id })),
    FinishedRename: ($, { id, name }) =>
      $.emit(
        LayersEvents.Edited({
          edit: Edit.Patched({ id, patch: { name: name.trim() }, isRunning: false }),
        }),
      ).emit(LayersEvents.ChangedRenaming({ id: null })),
    CanceledRename: ($) => $.emit(LayersEvents.ChangedRenaming({ id: null })),
  },
  view: (h, model) => {
    const { scope, project, selected, renaming } = h.props;
    const search = model.search.trim().toLowerCase();
    const top = project.layers.toReversed();
    const shown = top.filter((layer) => layer.name.toLowerCase().includes(search));
    const prefix = `${scope}-layer-`;
    const menuButton = (
      menu: "add" | "all",
      label: string,
      icon: IconData,
      entries: ReadonlyArray<MenuEntry<LayersMessage>>,
    ) =>
      MenuButton(h, {
        key: menu,
        open: model.menu === menu,
        entries,
        label,
        className: "ui-icon-button",
        children: Icon(h, icon, "ui-icon-sm"),
        onOpen: LayersMessage.OpenedMenu({ menu }),
        onClose: LayersMessage.ClosedMenu(),
      });
    const entries = rowEntries(layerOf(project, model.row));
    return h.section
      .class("canvas-panel")
      .attr("aria-label", "Layers")
      .children(
        h.header.class("canvas-panel-head").children(
          h.h2.children("Layers"),
          h.input
            .class("canvas-search")
            .attrs({ type: "search", placeholder: "Search", "aria-label": "Search layers" })
            .value(model.search)
            .on("input", ({ value }) => LayersMessage.TypedSearch({ text: value })),
          menuButton("add", "Add a layer", Add01Icon, addEntries),
          menuButton("all", "All layers", MoreHorizontalIcon, allEntries(project)),
        ),
        SortableList(h, {
          key: "layers",
          props: { items: shown.map((layer) => layer.id), disabled: search !== "" },
          onEmit: ({ from, to }) => {
            const moved = shown[from];
            return moved === undefined
              ? undefined
              : edited(Edit.Reordered({ id: moved.id, to: project.layers.length - 1 - to }));
          },
          view: (sortable) =>
            ContextMenu(h, {
              key: "row-menu",
              props: { open: entries.length > 0, items: itemsOf(entries) },
              onEmit: {
                RequestedOpen: ({ triggerId }) =>
                  triggerId?.startsWith(prefix) === true
                    ? LayersMessage.OpenedRowMenu({ id: triggerId.slice(prefix.length) })
                    : undefined,
                RequestedClose: () => LayersMessage.ClosedMenu(),
                Picked: ({ value }) => pickedIn(entries, value),
                Highlighted: () => undefined,
                Settled: () => undefined,
              },
              view: (menu) =>
                h.div.class("canvas-layers").children(
                  sortable.list(h.div.attr("role", "list")).children(
                    shown.map((layer) =>
                      sortable
                        .item({
                          element: menu.trigger(
                            h.div.class("canvas-layer").attrs({
                              id: prefix + layer.id,
                              role: "listitem",
                              tabindex: "-1",
                              "data-selected": layer.id === selected ? "" : undefined,
                              "data-hidden": layer.visible ? undefined : "",
                            }),
                          ),
                          id: layer.id,
                        })
                        .children(
                          layer.id === BACKGROUND
                            ? h.span.class("canvas-layer-handle")
                            : sortable
                                .handle({
                                  element: h.button.class("canvas-layer-handle"),
                                  id: layer.id,
                                })
                                .attr("aria-label", `Reorder ${layer.name}`)
                                .children(Icon(h, DragDropVerticalIcon, "ui-icon-sm")),
                          ...rowView(h, scope, layer, layer.id === renaming),
                        ),
                    ),
                  ),
                  shown.length === 0 &&
                    h.p
                      .class("canvas-note text-center")
                      .children(
                        project.layers.length === 0
                          ? "No layers yet."
                          : "No layer matches this search.",
                      ),
                  sortable
                    .status(h.div.class("sr-only"))
                    .children(announce(project, sortable.announcement)),
                  menuList(h, menu, entries),
                ),
            }),
        }),
      );
  },
});
